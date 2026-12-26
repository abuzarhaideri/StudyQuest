'use client';

import { useEffect, useState } from 'react';
import { getDb, type TimerState } from '@/lib/db';
import { watchTimerState } from '@/lib/db/timerState';

export type TimerStatus = 'running' | 'paused' | 'none';

function msLeft(timer: TimerState): number {
  return Math.max(0, Date.parse(timer.targetEndUtc) - Date.now());
}

/**
 * Whether there is a focus timer that has not ended, in any tab. Null until known.
 * Watches only while `enabled`.
 */
export function useTimerStatus(enabled = true): TimerStatus | null {
  const [status, setStatus] = useState<TimerStatus | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const stop = watchTimerState(
      getDb(),
      (timer) => {
        clearTimeout(expiry);
        if (!timer || timer.completedSessionId !== null) {
          setStatus('none');
        } else if (timer.pausedAtUtc !== null) {
          setStatus('paused');
        } else {
          const left = msLeft(timer);
          setStatus(left > 0 ? 'running' : 'none');
          if (left > 0) expiry = setTimeout(() => setStatus('none'), left);
        }
      },
      () => setStatus('none'),
    );
    return () => {
      stop();
      clearTimeout(expiry);
    };
  }, [enabled]);

  return status;
}
