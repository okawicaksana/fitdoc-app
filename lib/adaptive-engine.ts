// ============================================================================
// FitDoc — Adaptive Engine
// Pure, framework-agnostic TypeScript. No Supabase/React imports here so it
// stays unit-testable and reusable from server actions, route handlers, or
// client components alike.
// ============================================================================

import type { SplitType, WeeklyPlan, WorkoutLog, MuscleGroup } from '@/types/database';

// ----------------------------------------------------------------------------
// 1. SPLIT TEMPLATES
// The exact splits requested for each weekly training frequency.
// ----------------------------------------------------------------------------

export const SPLIT_TEMPLATES: Record<3 | 4 | 5, SplitType[]> = {
  3: ['Upper Push', 'Upper Pull', 'Legs'],
  4: ['Upper Push', 'Upper Pull', 'Legs', 'Upper Focus'],
  5: ['Upper Push', 'Upper Pull', 'Legs', 'Push Accent', 'Pull Accent'],
};

// Day offsets (from the plan's start_date) that spread training days out so
// the same muscle group isn't hit on consecutive days where avoidable —
// important for a schedule that already fights fatigue.
const DAY_OFFSETS: Record<3 | 4 | 5, number[]> = {
  3: [0, 2, 4],       // Mon / Wed / Fri
  4: [0, 1, 3, 4],    // Mon / Tue / Thu / Fri
  5: [0, 1, 2, 4, 5], // Mon / Tue / Wed / Fri / Sat (rest Thu + Sun)
};

export interface PlannedSession {
  dayOffset: number;
  date: string; // ISO date (YYYY-MM-DD)
  splitType: SplitType;
}

/**
 * Builds the week's session shells from a weekly_plans row.
 * Fatigue is NOT baked in here — it is applied per-session at check-in time
 * via `applyFatigueAdjustment`, because a doctor's fatigue on Wednesday can
 * look nothing like it did on Monday when the plan was created.
 */
export function generateWeeklySplit(
  availableDaysCount: 3 | 4 | 5,
  startDate: Date
): PlannedSession[] {
  const template = SPLIT_TEMPLATES[availableDaysCount];
  const offsets = DAY_OFFSETS[availableDaysCount];

  return template.map((splitType, i) => {
    const date = addDays(startDate, offsets[i]);
    return {
      dayOffset: offsets[i],
      date: toISODate(date),
      splitType,
    };
  });
}

// ----------------------------------------------------------------------------
// 2. FATIGUE ADJUSTMENT
// Applied on the day of / day before a session, using the doctor's
// self-reported fatigue_level (1 = fresh, 5 = post-call exhausted).
// ----------------------------------------------------------------------------

export type AdjustmentAction = 'keep' | 'quick_light' | 'shift_next_day';

export interface FatigueAdjustmentResult {
  action: AdjustmentAction;
  adjustedSplitType: SplitType;
  volumeMultiplier: number; // 1 = full volume, 0.6 = Quick Light (-40%)
  reason: string;
}

/**
 * Decides what to do with a *single* planned session given today's fatigue.
 * This backs the "Quick Swap / Adaptive Shift" 1-click feature: the UI can
 * call this to pre-select a suggested action, which the user then confirms.
 */
export function applyFatigueAdjustment(
  splitType: SplitType,
  fatigueLevel: 1 | 2 | 3 | 4 | 5
): FatigueAdjustmentResult {
  if (fatigueLevel >= 5) {
    return {
      action: 'shift_next_day',
      adjustedSplitType: splitType,
      volumeMultiplier: 1,
      reason:
        'Fatigue is at maximum (post-call / exhausted). Recovery outranks the stimulus today — pushing this session to tomorrow.',
    };
  }

  if (fatigueLevel === 4) {
    return {
      action: 'quick_light',
      adjustedSplitType: 'Quick Light',
      volumeMultiplier: 0.6,
      reason:
        'High fatigue reported. Converting to a Quick Light session (-40% volume) to keep the habit without digging a deeper recovery hole.',
    };
  }

  return {
    action: 'keep',
    adjustedSplitType: splitType,
    volumeMultiplier: 1,
    reason: 'Fatigue is manageable — proceeding with the full planned session.',
  };
}

/**
 * Explicit "Quick Swap" button handler: force today's session to Quick Light
 * regardless of the computed suggestion (user override).
 */
export function quickSwapToLightSession(splitType: SplitType): FatigueAdjustmentResult {
  return {
    action: 'quick_light',
    adjustedSplitType: 'Quick Light',
    volumeMultiplier: 0.6,
    reason: 'Manually switched to Quick Light — same movements, ~40% less volume.',
  };
}

/**
 * "Adaptive Shift": push a session's date forward by one day. If that
 * collides with the next already-planned session, cascades the push so two
 * sessions never land on the same calendar day.
 */
export function shiftSessionsForward(
  sessions: { id: string; date: string }[],
  sessionIdToShift: string
): { id: string; date: string }[] {
  const sorted = [...sessions].sort((a, b) => a.date.localeCompare(b.date));
  const startIdx = sorted.findIndex((s) => s.id === sessionIdToShift);
  if (startIdx === -1) return sessions;

  const result = [...sorted];
  for (let i = startIdx; i < result.length; i++) {
    const shiftedDate = toISODate(addDays(new Date(result[i].date), 1));
    const collidesWithNext = result[i + 1] && result[i + 1].date === shiftedDate;
    result[i] = { ...result[i], date: shiftedDate };
    if (!collidesWithNext) break; // stop cascading once there's no more collision
  }
  return result;
}

// ----------------------------------------------------------------------------
// 3. REST TIMER
// 90s–3min, scaled by muscle group (compound/leg work needs more ATP-PCr
// recovery) and nudged up if the last set was reported near-maximal (RPE).
// ----------------------------------------------------------------------------

export function getRestDurationSeconds(muscleGroup: MuscleGroup, lastSetRpe?: number | null): number {
  const base: Record<MuscleGroup, number> = {
    Legs: 150,
    Push: 120,
    Pull: 120,
    Core: 90,
  };

  let seconds = base[muscleGroup];
  if (typeof lastSetRpe === 'number' && lastSetRpe >= 9) seconds += 30;

  return Math.min(180, Math.max(90, seconds));
}

// ----------------------------------------------------------------------------
// 4. PROGRESSIVE OVERLOAD SUGGESTION
// Compares the most recent logged sets for an exercise against a target rep
// range and proposes the next session's starting weight ("Last Performance").
// ----------------------------------------------------------------------------

export interface OverloadSuggestion {
  suggestedWeightKg: number;
  note: string;
}

export function suggestNextLoad(
  lastSessionLogs: Pick<WorkoutLog, 'weight_kg' | 'reps' | 'rpe'>[],
  options: { targetRepsMax?: number; equipmentIncrementKg?: number } = {}
): OverloadSuggestion | null {
  if (lastSessionLogs.length === 0) return null;

  const targetRepsMax = options.targetRepsMax ?? 12;
  const increment = options.equipmentIncrementKg ?? 2.5;

  const lastWeight = lastSessionLogs[lastSessionLogs.length - 1].weight_kg;
  const allSetsHitTarget = lastSessionLogs.every((s) => s.reps >= targetRepsMax);
  const avgRpe =
    lastSessionLogs.reduce((sum, s) => sum + (s.rpe ?? 8), 0) / lastSessionLogs.length;

  if (allSetsHitTarget && avgRpe <= 8.5) {
    return {
      suggestedWeightKg: round(lastWeight + increment),
      note: `Every set hit ${targetRepsMax}+ reps at RPE ${avgRpe.toFixed(1)} — add ${increment}kg this session.`,
    };
  }

  if (avgRpe >= 9.5) {
    return {
      suggestedWeightKg: round(lastWeight - increment),
      note: `Last session ran very hot (avg RPE ${avgRpe.toFixed(1)}). Hold or drop ${increment}kg and rebuild reps.`,
    };
  }

  return {
    suggestedWeightKg: round(lastWeight),
    note: `Repeat ${lastWeight}kg and aim to add 1–2 reps per set before increasing load.`,
  };
}

// ----------------------------------------------------------------------------
// 5. AI RECOMMENDATION (Gemini) with Rule-Based Fallback
// Never blocks the UI: any Gemini failure (missing key, quota, network)
// silently falls back to the deterministic rule-based note.
// ----------------------------------------------------------------------------

export interface RecommendationInput {
  fatigueLevel: 1 | 2 | 3 | 4 | 5;
  availableDaysCount: 3 | 4 | 5;
  targetPhysique: 'bulking' | 'cutting' | 'recomp';
  recentSessionsCompleted: number; // last 7 days
  recentSessionsPlanned: number;
}

export function generateRuleBasedRecommendation(input: RecommendationInput): string {
  const adherence =
    input.recentSessionsPlanned > 0
      ? input.recentSessionsCompleted / input.recentSessionsPlanned
      : 1;

  const parts: string[] = [];

  if (input.fatigueLevel >= 4) {
    parts.push(
      'Reported fatigue is high — this week leans on Quick Light sessions and protects sleep over chasing PRs.'
    );
  } else if (input.fatigueLevel <= 2) {
    parts.push('Fatigue is low — a good week to push intensity on the main compound lifts.');
  } else {
    parts.push('Fatigue is moderate — train as planned, but don\u2019t hesitate to Quick Swap if a shift runs long.');
  }

  if (adherence < 0.6 && input.recentSessionsPlanned > 0) {
    parts.push('Adherence dipped last week — consider dropping to fewer, higher-quality sessions rather than skipping entirely.');
  }

  if (input.targetPhysique === 'cutting') {
    parts.push('On a cut: prioritize keeping working weights up even as sets feel harder, since that protects muscle mass.');
  } else if (input.targetPhysique === 'bulking') {
    parts.push('On a bulk: chase small, consistent load or rep increases each week rather than large jumps.');
  }

  return parts.join(' ');
}

/**
 * Calls Gemini (free tier) for a more personalized note. Falls back to the
 * rule-based engine on any error so the planner always returns *something*.
 * Requires GEMINI_API_KEY to be set server-side (route handler / server action).
 */
export async function getAIRecommendation(
  input: RecommendationInput,
  apiKey: string | undefined
): Promise<{ note: string; source: 'gemini' | 'rule-based' }> {
  if (!apiKey) {
    return { note: generateRuleBasedRecommendation(input), source: 'rule-based' };
  }

  try {
    const prompt = `You are a strength coach advising a doctor with a busy, unpredictable schedule.
Fatigue level (1=fresh, 5=exhausted): ${input.fatigueLevel}
Training days available this week: ${input.availableDaysCount}
Goal: ${input.targetPhysique}
Sessions completed vs planned in the last 7 days: ${input.recentSessionsCompleted}/${input.recentSessionsPlanned}

In 2-3 short sentences, give a direct, practical recommendation for this week's training. No preamble, no markdown.`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`Gemini API error: ${res.status}`);

    const data = await res.json();
    const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text || !text.trim()) throw new Error('Empty Gemini response');

    return { note: text.trim(), source: 'gemini' };
  } catch {
    return { note: generateRuleBasedRecommendation(input), source: 'rule-based' };
  }
}

// ----------------------------------------------------------------------------
// helpers
// ----------------------------------------------------------------------------

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
