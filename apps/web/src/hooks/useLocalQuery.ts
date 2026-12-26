'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { liveQuery, type Subscription } from 'dexie';
import { dayEndUtcMs, localDayOf } from '@studyquest/shared';
import { runtimeTimezone } from '@/lib/db/dayKey';
import { userMessage } from '@/lib/db/errors';

export interface LocalQuery<T> {
  /** null while loading and after a failure. */
  data: T | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  /** Reads again now. Resolves once `data` includes everything written before the call. */
  refresh: () => Promise<void>;
}

/** A form must not stay busy for longer than this after its change was stored. */
const REFRESH_LIMIT_MS = 5000;

function msUntilNextLocalDay(): number {
  const tz = runtimeTimezone();
  const now = Date.now();
  return dayEndUtcMs(localDayOf(now, tz), tz) - now;
}

/**
 * Loads data from the local database and keeps it current while the page stays open:
 * after a change to any table `load` read, in this tab or another (a timer can finish
 * on any page), when the local day rolls over, and when the tab becomes visible again.
 * None of these goes back to the loading state.
 *
 * `load` must only read, and must keep its identity between renders.
 */
export function useLocalQuery<T>(
  load: () => Promise<T>,
  failureMessage: string,
): LocalQuery<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const readAgain = useRef<(() => void) | null>(null);
  const waiting = useRef<(() => void)[]>([]);

  const retry = useCallback(() => {
    setError(null);
    setAttempt((count) => count + 1);
  }, []);

  const refresh = useCallback(
    () =>
      new Promise<void>((resolve) => {
        if (!readAgain.current) return resolve();
        waiting.current.push(resolve);
        // Dexie reports nothing when the browser closes the database during a read.
        window.setTimeout(resolve, REFRESH_LIMIT_MS);
        readAgain.current();
      }),
    [],
  );

  useEffect(() => {
    let subscription: Subscription | undefined;
    let rollover: number | undefined;
    const settle = () => waiting.current.splice(0).forEach((resolve) => resolve());

    const subscribe = () => {
      subscription?.unsubscribe();
      subscription = liveQuery(load).subscribe({
        next: (loaded) => {
          setData(loaded);
          setError(null);
          settle();
        },
        error: (err: unknown) => {
          setData(null);
          setError(userMessage(err, failureMessage));
          settle();
        },
      });
      window.clearTimeout(rollover);
      // A second of slack, because timers may fire slightly early.
      rollover = window.setTimeout(subscribe, msUntilNextLocalDay() + 1000);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') subscribe();
    };

    readAgain.current = subscribe;
    subscribe();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      readAgain.current = null;
      settle();
      subscription?.unsubscribe();
      window.clearTimeout(rollover);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [load, failureMessage, attempt]);

  return { data, loading: data === null && error === null, error, retry, refresh };
}
