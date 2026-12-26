'use client';

import { useEffect, useState } from 'react';
import { getDb, type TimerState } from '@/lib/db';
import { watchTimerState } from '@/lib/db/timerState';

function msLeft(timer: TimerState): number {
  const ended = timer.completedSessionId !== null || timer.pausedAtUtc !== null;
  return ended ? 0 : Math.max(0, Date.parse(timer.targetEndUtc) - Date.now());
}

/**
 * Whether a focus timer is counting down, in any tab. Null until known; a paused
 * timer does not count. Watches only while `enabled`.
 */
export function useTimerRunning(enabled: boolean): boolean | null {
  const [running, setRunning] = useState<boolean | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    const stop = watchTimerState(
      getDb(),
      (timer) => {
        clearTimeout(expiry);
        const left = timer ? msLeft(timer) : 0;
        setRunning(left > 0);
        if (left > 0) expiry = setTimeout(() => setRunning(false), left);
      },
      () => setRunning(false),
    );
    return () => {
      stop();
      clearTimeout(expiry);
    };
  }, [enabled]);

  return running;
}
