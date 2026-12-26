'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTimer } from './hooks/useTimer';

/**
 * Mounted once in the app shell: saves a finished timer while the user is on
 * another page and says what happened. The timer page shows all this itself.
 */
export function TimerWatcher() {
  const { phase, run, dismiss } = useTimer();
  const onTimerPage = usePathname() === '/focus';

  let message: string | null = null;
  if (run && !onTimerPage) {
    if (phase === 'completed') {
      message = `Time is up. Your ${run.presetMin}-minute session has been saved.`;
    } else if (phase === 'overlap') {
      message = `Time is up. Your ${run.presetMin}-minute session overlaps another one and is not saved yet.`;
    } else if (phase === 'saveFailed') {
      message = `Time is up, but your ${run.presetMin}-minute session could not be saved yet.`;
    }
  }

  return (
    <div role="status">
      {message !== null && (
        <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-primary bg-card p-4 text-sm text-card-foreground">
          <p className="min-w-0 flex-1">{message}</p>
          {phase === 'completed' ? (
            <button
              type="button"
              onClick={() => void dismiss()}
              className="rounded font-medium text-primary underline focus:outline-none focus:ring-2 focus:ring-primary"
            >
              Dismiss
            </button>
          ) : (
            <Link
              href="/focus"
              className="rounded font-medium text-primary underline focus:outline-none focus:ring-2 focus:ring-primary"
            >
              Open timer
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
