'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Zap, CalendarClock, Loader2, AlertTriangle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { RestTimer } from '@/components/workout/RestTimer';
import { ExerciseCard } from '@/components/workout/ExerciseCard';
import {
  getRestDurationSeconds,
  quickSwapToLightSession,
} from '@/lib/adaptive-engine';
import type { Exercise, MuscleGroup, SplitType, WorkoutLog, WorkoutSession } from '@/types/database';

// Which muscle groups populate a session, per split type.
// NOTE: 'Quick Light' intentionally keeps a broad pool because the original
// split is overwritten on swap — see the inline comment near handleQuickSwap.
const SPLIT_MUSCLE_MAP: Record<SplitType, MuscleGroup[]> = {
  'Upper Push': ['Push'],
  'Upper Pull': ['Pull'],
  Legs: ['Legs'],
  FullBody: ['Push', 'Pull', 'Legs'],
  'Quick Light': ['Push', 'Pull', 'Legs', 'Core'],
  'Push Accent': ['Push', 'Core'],
  'Pull Accent': ['Pull', 'Core'],
  'Upper Focus': ['Push', 'Pull'],
};

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function WorkoutPage() {
  const supabase = createClient();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [session, setSession] = useState<WorkoutSession | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [lastPerformance, setLastPerformance] = useState<Record<string, WorkoutLog[]>>({});
  const [restConfig, setRestConfig] = useState<{ duration: number; triggerKey: number }>({
    duration: 120,
    triggerKey: 0,
  });
  const [swapping, setSwapping] = useState(false);

  // --------------------------------------------------------------------
  // Load today's session (or create a sensible default) + its exercises
  // --------------------------------------------------------------------
  const loadSession = useCallback(async () => {
    setLoading(true);
    setError(null);

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push('/login');
      return;
    }
    setUserId(user.id);

    const today = todayISO();

    let { data: existingSession } = await supabase
      .from('workout_sessions')
      .select('*')
      .eq('user_id', user.id)
      .eq('date', today)
      .maybeSingle();

    if (!existingSession) {
      // Fallback for standalone use of this page without the Weekly Planner
      // having run yet: create a default Upper Push day.
      const { data: created, error: createError } = await supabase
        .from('workout_sessions')
        .insert({
          user_id: user.id,
          weekly_plan_id: null,
          date: today,
          split_type: 'Upper Push' as SplitType,
          completed: false,
        })
        .select()
        .single();

      if (createError) {
        setError(createError.message);
        setLoading(false);
        return;
      }
      existingSession = created;
    }

    setSession(existingSession);

    const muscleGroups = SPLIT_MUSCLE_MAP[existingSession.split_type as SplitType];
    const { data: exerciseRows, error: exError } = await supabase
      .from('exercises')
      .select('*')
      .in('muscle_group', muscleGroups)
      .limit(6);

    if (exError) {
      setError(exError.message);
      setLoading(false);
      return;
    }
    setExercises(exerciseRows ?? []);

    const { data: logRows } = await supabase
      .from('workout_logs')
      .select('*')
      .eq('session_id', existingSession.id)
      .order('set_number', { ascending: true });
    setLogs(logRows ?? []);

    // Progressive overload reference: most recent PAST session's sets, per exercise.
    const perfEntries = await Promise.all(
      (exerciseRows ?? []).map(async (ex) => {
        const perf = await fetchLastPerformance(ex.id, existingSession!.id, user.id);
        return [ex.id, perf] as const;
      })
    );
    setLastPerformance(Object.fromEntries(perfEntries));

    setLoading(false);
  }, [supabase, router]);

  async function fetchLastPerformance(
    exerciseId: string,
    currentSessionId: string,
    forUserId: string
  ): Promise<WorkoutLog[]> {
    const { data } = await supabase
      .from('workout_logs')
      .select('*, workout_sessions!inner(user_id, date)')
      .eq('exercise_id', exerciseId)
      .eq('workout_sessions.user_id', forUserId)
      .neq('session_id', currentSessionId)
      .order('created_at', { ascending: false })
      .limit(12);

    if (!data || data.length === 0) return [];
    const mostRecentSessionId = (data[0] as WorkoutLog).session_id;
    return (data as WorkoutLog[])
      .filter((log) => log.session_id === mostRecentSessionId)
      .sort((a, b) => a.set_number - b.set_number);
  }

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  // --------------------------------------------------------------------
  // Log a set -> persist to Supabase -> auto-start the rest timer
  // --------------------------------------------------------------------
  async function handleLogSet(
    exerciseId: string,
    data: { weight_kg: number; reps: number; rpe: number | null }
  ) {
    if (!session) return;

    const setNumber = logs.filter((l) => l.exercise_id === exerciseId).length + 1;

    const { data: inserted, error: insertError } = await supabase
      .from('workout_logs')
      .insert({
        session_id: session.id,
        exercise_id: exerciseId,
        set_number: setNumber,
        weight_kg: data.weight_kg,
        reps: data.reps,
        rpe: data.rpe,
      })
      .select()
      .single();

    if (insertError || !inserted) {
      setError(insertError?.message ?? 'Could not save that set.');
      return;
    }

    setLogs((prev) => [...prev, inserted]);

    const exercise = exercises.find((e) => e.id === exerciseId);
    const duration = getRestDurationSeconds(exercise?.muscle_group ?? 'Push', data.rpe);
    setRestConfig({ duration, triggerKey: Date.now() });
  }

  // --------------------------------------------------------------------
  // Quick Swap -> Quick Light (-40% volume), 1 click
  // --------------------------------------------------------------------
  async function handleQuickSwap() {
    if (!session || session.split_type === 'Quick Light') return;
    setSwapping(true);
    const result = quickSwapToLightSession(session.split_type);

    const { error: updateError } = await supabase
      .from('workout_sessions')
      .update({ split_type: result.adjustedSplitType })
      .eq('id', session.id);

    if (!updateError) {
      setSession({ ...session, split_type: result.adjustedSplitType });
    } else {
      setError(updateError.message);
    }
    setSwapping(false);
  }

  // --------------------------------------------------------------------
  // Adaptive Shift -> push this session to tomorrow, 1 click
  // --------------------------------------------------------------------
  async function handleShiftTomorrow() {
    if (!session) return;
    setSwapping(true);
    const next = new Date(session.date);
    next.setDate(next.getDate() + 1);
    const nextISO = next.toISOString().slice(0, 10);

    const { error: updateError } = await supabase
      .from('workout_sessions')
      .update({ date: nextISO })
      .eq('id', session.id);

    if (!updateError) {
      setSession({ ...session, date: nextISO });
    } else {
      setError(updateError.message);
    }
    setSwapping(false);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-base-950">
        <Loader2 className="h-6 w-6 animate-spin text-clinical" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-base-950 px-6 text-center">
        <AlertTriangle className="h-6 w-6 text-vital" />
        <p className="text-sm text-slate-300">{error}</p>
      </div>
    );
  }

  const isToday = session?.date === todayISO();

  return (
    <div className="min-h-screen bg-base-950 pb-40">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-base-700 bg-base-950/95 px-4 py-4 backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              {isToday ? 'Today' : session?.date}
            </div>
            <h1 className="font-display text-lg font-semibold text-white">
              {session?.split_type}
            </h1>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleQuickSwap}
              disabled={swapping || session?.split_type === 'Quick Light'}
              className="flex items-center gap-1.5 rounded-lg border border-base-700 px-3 py-2 text-xs font-medium text-slate-300 hover:border-clinical hover:text-clinical disabled:opacity-40"
            >
              <Zap className="h-3.5 w-3.5" /> Quick Light
            </button>
            <button
              onClick={handleShiftTomorrow}
              disabled={swapping}
              className="flex items-center gap-1.5 rounded-lg border border-base-700 px-3 py-2 text-xs font-medium text-slate-300 hover:border-vital hover:text-vital disabled:opacity-40"
            >
              <CalendarClock className="h-3.5 w-3.5" /> Shift
            </button>
          </div>
        </div>

        {session?.split_type === 'Quick Light' && (
          <div className="mt-3 rounded-lg bg-vital/10 px-3 py-2 text-xs text-vital">
            Quick Light active — aim for roughly 40% less total volume than a full session (fewer
            sets, same movements).
          </div>
        )}
      </header>

      {/* Exercise list */}
      <main className="space-y-3 px-4 py-4">
        {exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            currentSetLogs={logs.filter((l) => l.exercise_id === exercise.id)}
            lastPerformanceLogs={lastPerformance[exercise.id] ?? []}
            onLogSet={handleLogSet}
          />
        ))}
      </main>

      {/* Rest timer stays reachable while scrolling the exercise list */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-base-700 bg-base-950/95 px-4 py-3 backdrop-blur">
        <RestTimer
          durationSeconds={restConfig.duration}
          triggerKey={restConfig.triggerKey}
        />
      </div>
    </div>
  );
}
