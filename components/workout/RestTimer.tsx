'use client';

import { useEffect, useRef, useState } from 'react';
import { Play, Pause, SkipForward, Plus, Minus } from 'lucide-react';

interface RestTimerProps {
  durationSeconds: number;
  /** Bump this number from the parent every time a new set is logged to (re)start the timer. */
  triggerKey: number;
  onComplete?: () => void;
}

export function RestTimer({ durationSeconds, triggerKey, onComplete }: RestTimerProps) {
  const [remaining, setRemaining] = useState(durationSeconds);
  const [running, setRunning] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isFirstRender = useRef(true);

  // (Re)start automatically whenever the parent signals a new set was logged.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    setRemaining(durationSeconds);
    setRunning(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerKey]);

  useEffect(() => {
    if (!running) return;
    intervalRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(intervalRef.current!);
          setRunning(false);
          onComplete?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const pct = durationSeconds > 0 ? Math.max(0, Math.min(1, remaining / durationSeconds)) : 0;
  const circumference = 2 * Math.PI * 54;
  const dashOffset = circumference * (1 - pct);
  const mm = Math.floor(remaining / 60).toString().padStart(2, '0');
  const ss = (remaining % 60).toString().padStart(2, '0');
  const isFlatline = remaining === 0;

  return (
    <div className="flex items-center gap-4 rounded-card border border-base-700 bg-base-900 p-4">
      <div className="relative h-24 w-24 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r="54" fill="none" stroke="#2A3238" strokeWidth="8" />
          <circle
            cx="60"
            cy="60"
            r="54"
            fill="none"
            stroke="#2DD4BF"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-data text-xl font-semibold tabular-nums text-white">
            {mm}:{ss}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-slate-500">
            {running ? 'resting' : isFlatline ? 'go' : 'paused'}
          </span>
        </div>
      </div>

      <div className="flex-1">
        {/* ECG pulse strip: spikes while resting, flatlines (in the clinical
            teal, signalling "stable / ready") once the rest window ends. */}
        <svg viewBox="0 0 200 36" className="h-8 w-full">
          <path
            d={
              isFlatline
                ? 'M0,18 L200,18'
                : 'M0,18 L40,18 L48,3 L56,33 L64,18 L100,18 L108,3 L116,33 L124,18 L200,18'
            }
            fill="none"
            stroke={isFlatline ? '#2DD4BF' : '#E5484D'}
            strokeWidth="2"
            className="transition-all duration-500"
          />
        </svg>

        <div className="mt-2 flex items-center gap-2">
          <button
            aria-label="Subtract 15 seconds"
            onClick={() => setRemaining((r) => Math.max(0, r - 15))}
            className="rounded-lg border border-base-700 p-1.5 text-slate-400 hover:text-white"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            aria-label={running ? 'Pause timer' : 'Resume timer'}
            onClick={() => setRunning((r) => !r)}
            className="rounded-lg bg-clinical/10 px-3 py-1.5 text-clinical hover:bg-clinical/20"
          >
            {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            aria-label="Add 15 seconds"
            onClick={() => setRemaining((r) => r + 15)}
            className="rounded-lg border border-base-700 p-1.5 text-slate-400 hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            aria-label="Skip rest"
            onClick={() => {
              setRunning(false);
              setRemaining(0);
              onComplete?.();
            }}
            className="ml-auto rounded-lg border border-base-700 p-1.5 text-slate-400 hover:text-white"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
