import type { SplitType } from '@/types/database';
import type { PlannedSession } from '@/lib/adaptive-engine';

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

const SPLIT_DOT: Record<SplitType, string> = {
  'Upper Push': 'bg-muscle-push',
  'Push Accent': 'bg-muscle-push',
  'Upper Pull': 'bg-muscle-pull',
  'Pull Accent': 'bg-muscle-pull',
  Legs: 'bg-muscle-legs',
  'Upper Focus': 'bg-muscle-core',
  FullBody: 'bg-muscle-core',
  'Quick Light': 'bg-clinical',
};

interface WeekPreviewProps {
  /** Must be the Monday that anchors `plannedSessions[].dayOffset`. */
  weekStart: Date;
  plannedSessions: PlannedSession[];
}

export function WeekPreview({ weekStart, plannedSessions }: WeekPreviewProps) {
  const todayISO = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid grid-cols-7 gap-1.5">
      {WEEKDAY_LABELS.map((label, dayOffset) => {
        const cellDate = new Date(weekStart);
        cellDate.setDate(cellDate.getDate() + dayOffset);
        const cellISO = cellDate.toISOString().slice(0, 10);

        const session = plannedSessions.find((s) => s.dayOffset === dayOffset);
        const isToday = cellISO === todayISO;

        return (
          <div
            key={label}
            className={`flex flex-col items-center gap-1.5 rounded-lg border px-1 py-2.5 ${
              isToday ? 'border-clinical/60 bg-clinical/5' : 'border-base-700 bg-base-800'
            }`}
          >
            <span className="text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
            <span className="font-data text-[11px] text-slate-400">{cellDate.getDate()}</span>
            {session ? (
              <>
                <span className={`h-2 w-2 rounded-full ${SPLIT_DOT[session.splitType]}`} />
                <span className="text-center text-[9px] leading-tight text-slate-300">
                  {session.splitType}
                </span>
              </>
            ) : (
              <span className="text-[9px] text-slate-600">Rest</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
