'use client';

/**
 * TimerView — the main Focus Timer UI component.
 *
 * Four states (Requirements 5.1–5.8):
 *  idle      — preset selector (30/45/60/90 min) + optional subject picker
 *  running   — MM:SS countdown + Pause + Reset
 *  paused    — MM:SS frozen at pause point + Resume + Reset
 *  completed — completion message + "Start New" button
 *
 * Countdown is always derived from targetEndMs - Date.now(), never from
 * accumulated interval ticks (Requirement 5.1).
 */

import { Timer } from 'lucide-react';
import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import { useTimer } from './hooks/useTimer';

/** Format milliseconds as MM:SS. */
function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TimerView() {
  const { state, remainingMs, start, pause, resume, reset, dismiss } = useTimer();

  // ── Idle state ──────────────────────────────────────────────────────────
  if (state.status === 'idle') {
    return (
      <div className="flex flex-col items-center gap-8 py-10">
        <div className="text-center">
          <div className="mb-2 flex justify-center">
            <Timer className="h-12 w-12 text-primary" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-bold text-foreground">Focus Timer</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a preset to start a focused study session.
          </p>
        </div>

        {/* Preset buttons */}
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          role="group"
          aria-label="Timer presets"
        >
          {(TIMER_PRESETS as readonly TimerPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => start(preset)}
              className={[
                'rounded-xl border border-border bg-card px-6 py-5 text-center',
                'shadow-sm transition-all hover:border-primary hover:bg-primary/5',
                'focus:outline-none focus:ring-2 focus:ring-primary',
              ].join(' ')}
              aria-label={`Start ${preset}-minute timer`}
            >
              <span className="block text-2xl font-bold text-foreground">
                {preset}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                min
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ── Completed state ──────────────────────────────────────────────────────
  if (state.status === 'completed') {
    return (
      <div className="flex flex-col items-center gap-6 py-16 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
          <Timer className="h-10 w-10 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-foreground">
            Session Complete!
          </h2>
          <p className="mt-2 text-muted-foreground">
            Great work — your {state.presetMinutes}-minute study session has been saved.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className={[
            'rounded-xl bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground',
            'hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-opacity',
          ].join(' ')}
        >
          Start New
        </button>
      </div>
    );
  }

  // ── Running / Paused state ───────────────────────────────────────────────
  const isPaused = state.status === 'paused';
  const displayMs = remainingMs;
  const totalMs = state.presetMinutes * 60_000;
  const progressPct = totalMs > 0 ? Math.max(0, Math.min(100, (displayMs / totalMs) * 100)) : 0;

  return (
    <div className="flex flex-col items-center gap-8 py-10">
      {/* Circular-ish progress indicator */}
      <div className="relative flex items-center justify-center">
        <svg
          width="200"
          height="200"
          aria-hidden="true"
          className={isPaused ? 'opacity-70' : 'opacity-100'}
        >
          {/* Background track */}
          <circle
            cx="100"
            cy="100"
            r="88"
            fill="none"
            stroke="var(--color-muted)"
            strokeWidth="8"
          />
          {/* Progress arc (counter-clockwise as time runs out) */}
          <circle
            cx="100"
            cy="100"
            r="88"
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 88}`}
            strokeDashoffset={`${(1 - progressPct / 100) * 2 * Math.PI * 88}`}
            transform="rotate(-90 100 100)"
            style={{ transition: 'stroke-dashoffset 1s linear' }}
          />
        </svg>

        {/* MM:SS countdown centred inside the arc */}
        <div className="absolute flex flex-col items-center">
          <span
            className="text-5xl font-mono font-bold tabular-nums text-foreground"
            aria-live="polite"
            aria-label={`${formatMmSs(displayMs)} remaining`}
          >
            {formatMmSs(displayMs)}
          </span>
          <span className="mt-1 text-sm text-muted-foreground">
            {isPaused ? 'Paused' : `${state.presetMinutes} min`}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex gap-3">
        {isPaused ? (
          <button
            type="button"
            onClick={resume}
            className={[
              'rounded-xl bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground',
              'hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-opacity',
            ].join(' ')}
            aria-label="Resume timer"
          >
            Resume
          </button>
        ) : (
          <button
            type="button"
            onClick={pause}
            className={[
              'rounded-xl bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground',
              'hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-opacity',
            ].join(' ')}
            aria-label="Pause timer"
          >
            Pause
          </button>
        )}

        <button
          type="button"
          onClick={reset}
          className={[
            'rounded-xl border border-border px-6 py-3 text-sm font-medium text-foreground',
            'hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors',
          ].join(' ')}
          aria-label="Reset timer"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
