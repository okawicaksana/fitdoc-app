'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Sparkles, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { WeekPreview } from '@/components/planner/WeekPreview';
import { generateWeeklySplit, type PlannedSession } from '@/lib/adaptive-engine';
import type { TargetPhysique } from '@/types/database';

const FATIGUE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Segar',
  2: 'Ringan',
  3: 'Sedang',
  4: 'Lelah',
  5: 'Habis',
};

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 = Sun ... 6 = Sat
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export default function PlannerPage() {
  const supabase = createClient();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [targetPhysique, setTargetPhysique] = useState<TargetPhysique>('recomp');

  const [availableDays, setAvailableDays] = useState<3 | 4 | 5>(4);
  const [fatigueLevel, setFatigueLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);

  const [recommendation, setRecommendation] = useState<{
    note: string;
    source: 'gemini' | 'rule-based';
  } | null>(null);
  const [loadingRecommendation, setLoadingRecommendation] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const weekStart = useMemo(() => {
    const monday = getMonday(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return monday;
  }, [weekOffset]);

  const plannedSessions: PlannedSession[] = useMemo(
    () => generateWeeklySplit(availableDays, weekStart),
    [availableDays, weekStart]
  );

  // ------------------------------------------------------------------
  // Initial load: auth guard (middleware already protects this route,
  // this is just to get the user id) + profile for target_physique.
  // ------------------------------------------------------------------
  useEffect(() => {
    async function init() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push('/login?next=/planner');
        return;
      }
      setUserId(user.id);

      const { data: profile } = await supabase
        .from('users_profile')
        .select('target_physique')
        .eq('user_id', user.id)
        .maybeSingle();

      if (profile) setTargetPhysique(profile.target_physique);
      setLoading(false);
    }
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recommendation goes stale whenever the inputs it depends on change.
  useEffect(() => {
    setRecommendation(null);
  }, [availableDays, fatigueLevel]);

  async function handleGetRecommendation() {
    setLoadingRecommendation(true);
    setError(null);
    try {
      const res = await fetch('/api/recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fatigueLevel, availableDaysCount: availableDays }),
      });
      if (!res.ok) throw new Error('Gagal mengambil rekomendasi.');
      const data = await res.json();
      setRecommendation(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mengambil rekomendasi.');
    } finally {
      setLoadingRecommendation(false);
    }
  }

  // ------------------------------------------------------------------
  // Save: weekly_plans row + one workout_sessions row per planned day.
  // Clears any existing *uncompleted* sessions in the same date range
  // first, so regenerating a plan for the same week doesn't duplicate.
  // ------------------------------------------------------------------
  async function handleSavePlan() {
    if (!userId) return;
    setSaving(true);
    setError(null);

    const startDateISO = weekStart.toISOString().slice(0, 10);
    const sessionDates = plannedSessions.map((s) => s.date);

    const { data: newPlan, error: planError } = await supabase
      .from('weekly_plans')
      .insert({
        user_id: userId,
        start_date: startDateISO,
        available_days_count: availableDays,
        fatigue_level: fatigueLevel,
        ai_recommendation_notes: recommendation?.note ?? null,
      })
      .select()
      .single();

    if (planError || !newPlan) {
      setError(planError?.message ?? 'Gagal menyimpan rencana.');
      setSaving(false);
      return;
    }

    // Remove any not-yet-completed sessions already sitting on these dates
    // (e.g. the user is regenerating this week's plan).
    await supabase
      .from('workout_sessions')
      .delete()
      .eq('user_id', userId)
      .eq('completed', false)
      .in('date', sessionDates);

    const { error: sessionsError } = await supabase.from('workout_sessions').insert(
      plannedSessions.map((s) => ({
        user_id: userId,
        weekly_plan_id: newPlan.id,
        date: s.date,
        split_type: s.splitType,
        completed: false,
      }))
    );

    if (sessionsError) {
      setError(sessionsError.message);
      setSaving(false);
      return;
    }

    setSaving(false);
    setSaved(true);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-base-950">
        <Loader2 className="h-6 w-6 animate-spin text-clinical" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base-950 px-4 pb-16 pt-6">
      <header className="mb-6">
        <div className="text-[11px] uppercase tracking-wide text-slate-500">Adaptive Planner</div>
        <h1 className="font-display text-xl font-semibold text-white">Rencana Minggu Ini</h1>
      </header>

      {/* Week toggle */}
      <div className="mb-5 flex gap-2">
        {(['Minggu Ini', 'Minggu Depan'] as const).map((label, i) => (
          <button
            key={label}
            onClick={() => setWeekOffset(i as 0 | 1)}
            className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
              weekOffset === i
                ? 'bg-clinical/10 text-clinical'
                : 'border border-base-700 text-slate-400 hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Available days */}
      <section className="mb-5">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Hari latihan tersedia minggu ini
        </label>
        <div className="grid grid-cols-3 gap-2">
          {[3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => setAvailableDays(n as 3 | 4 | 5)}
              className={`rounded-lg border py-3 text-center font-data text-sm font-semibold transition ${
                availableDays === n
                  ? 'border-vital bg-vital/10 text-vital'
                  : 'border-base-700 text-slate-400 hover:text-white'
              }`}
            >
              {n} Hari
            </button>
          ))}
        </div>
      </section>

      {/* Fatigue level */}
      <section className="mb-5">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Tingkat kelelahan saat ini (jadwal praktek)
        </label>
        <div className="grid grid-cols-5 gap-1.5">
          {([1, 2, 3, 4, 5] as const).map((n) => (
            <button
              key={n}
              onClick={() => setFatigueLevel(n)}
              className={`rounded-lg border py-2.5 text-center transition ${
                fatigueLevel === n
                  ? 'border-clinical bg-clinical/10 text-clinical'
                  : 'border-base-700 text-slate-400 hover:text-white'
              }`}
            >
              <div className="font-data text-sm font-semibold">{n}</div>
              <div className="text-[9px] leading-tight">{FATIGUE_LABELS[n]}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Preview */}
      <section className="mb-5">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Pratinjau split minggu ini
        </label>
        <WeekPreview weekStart={weekStart} plannedSessions={plannedSessions} />
      </section>

      {/* AI / rule-based recommendation */}
      <section className="mb-5 rounded-card border border-base-700 bg-base-900 p-4">
        {!recommendation ? (
          <button
            onClick={handleGetRecommendation}
            disabled={loadingRecommendation}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-clinical/40 py-2.5 text-sm font-medium text-clinical hover:bg-clinical/10 disabled:opacity-50"
          >
            {loadingRecommendation ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            Dapatkan Rekomendasi
          </button>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wide text-slate-500">
                Catatan Adaptive Engine
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  recommendation.source === 'gemini'
                    ? 'bg-clinical/10 text-clinical'
                    : 'bg-base-700 text-slate-400'
                }`}
              >
                {recommendation.source === 'gemini' ? 'Gemini AI' : 'Rule-Based'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-300">{recommendation.note}</p>
          </div>
        )}
      </section>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg bg-vital/10 px-3 py-2 text-xs text-vital">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {saved ? (
        <div className="rounded-card border border-clinical/40 bg-clinical/10 p-4 text-center">
          <CheckCircle2 className="mx-auto mb-2 h-5 w-5 text-clinical" />
          <p className="mb-3 text-sm text-slate-200">Rencana minggu ini tersimpan.</p>
          <button
            onClick={() => router.push('/workout')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-vital px-4 py-2 text-sm font-medium text-white"
          >
            Ke sesi hari ini <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button
          onClick={handleSavePlan}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-vital py-3 text-sm font-medium text-white disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Simpan Rencana Minggu Ini
        </button>
      )}

      <p className="mt-3 text-center text-[11px] text-slate-600">
        Target fisik saat ini: <span className="text-slate-400">{targetPhysique}</span> — ubah di
        halaman profil.
      </p>
    </div>
  );
}
