'use client';

import { useState } from 'react';
import { Plus, TrendingUp } from 'lucide-react';
import type { Exercise, WorkoutLog } from '@/types/database';
import { suggestNextLoad } from '@/lib/adaptive-engine';

interface ExerciseCardProps {
  exercise: Exercise;
  /** Sets already logged THIS session for this exercise. */
  currentSetLogs: WorkoutLog[];
  /** Sets logged the last time this exercise was performed (progressive overload reference). */
  lastPerformanceLogs: WorkoutLog[];
  onLogSet: (
    exerciseId: string,
    data: { weight_kg: number; reps: number; rpe: number | null }
  ) => Promise<void>;
}

const muscleColor: Record<Exercise['muscle_group'], string> = {
  Push: 'text-muscle-push border-muscle-push/30 bg-muscle-push/10',
  Pull: 'text-muscle-pull border-muscle-pull/30 bg-muscle-pull/10',
  Legs: 'text-muscle-legs border-muscle-legs/30 bg-muscle-legs/10',
  Core: 'text-muscle-core border-muscle-core/30 bg-muscle-core/10',
};

export function ExerciseCard({
  exercise,
  currentSetLogs,
  lastPerformanceLogs,
  onLogSet,
}: ExerciseCardProps) {
  const [weight, setWeight] = useState('');
  const [reps, setReps] = useState('');
  const [rpe, setRpe] = useState('');
  const [saving, setSaving] = useState(false);

  const suggestion = suggestNextLoad(lastPerformanceLogs);
  const lastSet = lastPerformanceLogs[lastPerformanceLogs.length - 1];

  async function handleAddSet() {
    const w = parseFloat(weight);
    const r = parseInt(reps, 10);
    if (Number.isNaN(w) || Number.isNaN(r)) return;

    setSaving(true);
    try {
      await onLogSet(exercise.id, {
        weight_kg: w,
        reps: r,
        rpe: rpe ? parseFloat(rpe) : null,
      });
      setReps('');
      setRpe('');
      // weight stays prefilled — most people repeat the same load across sets
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-card border border-base-700 bg-base-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-white">{exercise.name}</h3>
          <span
            className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              muscleColor[exercise.muscle_group]
            }`}
          >
            {exercise.muscle_group} · {exercise.default_equipment}
          </span>
        </div>
        {lastSet && (
          <div className="shrink-0 text-right">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Last time</div>
            <div className="font-data text-sm text-slate-300">
              {lastSet.weight_kg}kg × {lastSet.reps}
            </div>
          </div>
        )}
      </div>

      {suggestion && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-clinical/10 px-3 py-2 text-xs leading-relaxed text-clinical">
          <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{suggestion.note}</span>
        </div>
      )}

      {currentSetLogs.length > 0 && (
        <div className="mt-3 space-y-1">
          {currentSetLogs.map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between rounded-lg bg-base-800 px-3 py-1.5 font-data text-sm text-slate-200"
            >
              <span className="text-slate-500">Set {log.set_number}</span>
              <span>
                {log.weight_kg}kg × {log.reps}
                {log.rpe ? ` @ RPE ${log.rpe}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 grid grid-cols-4 gap-2">
        <input
          inputMode="decimal"
          placeholder={suggestion ? String(suggestion.suggestedWeightKg) : 'kg'}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          className="col-span-1 rounded-lg border border-base-700 bg-base-800 px-2 py-2 text-center font-data text-sm text-white placeholder:text-slate-600"
        />
        <input
          inputMode="numeric"
          placeholder="reps"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          className="col-span-1 rounded-lg border border-base-700 bg-base-800 px-2 py-2 text-center font-data text-sm text-white placeholder:text-slate-600"
        />
        <input
          inputMode="decimal"
          placeholder="RPE"
          value={rpe}
          onChange={(e) => setRpe(e.target.value)}
          className="col-span-1 rounded-lg border border-base-700 bg-base-800 px-2 py-2 text-center font-data text-sm text-white placeholder:text-slate-600"
        />
        <button
          onClick={handleAddSet}
          disabled={saving || !weight || !reps}
          className="col-span-1 flex items-center justify-center gap-1 rounded-lg bg-vital px-2 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Set
        </button>
      </div>
    </div>
  );
}
