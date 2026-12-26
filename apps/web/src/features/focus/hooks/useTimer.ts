'use client';

/**
 * React binding for the stored timer run (Requirements 5.1-5.8, 3.9).
 *
 * The run in IndexedDB is the only state: it is watched live, so other tabs
 * and reloads show the same timer. One interval re-reads the clock; reaching
 * the target end calls the exactly-once completion transaction.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TimerPreset } from '@studyquest/shared';
import { getDb } from '@/lib/db/db';
import { runtimeTimezone } from '@/lib/db/dayKey';
import { userMessage } from '@/lib/db/errors';
import {
  completeTimerRun,
  discardTimerRun,
  dismissTimerRun,
  watchTimerState,
  type TimerConflict,
  type TimerRun,
} from '@/lib/db/timerState';
import {
  applyTimerAction,
  isTimerExpired,
  remainingMs,
  toTimerState,
} from '../timerReducer';

export type TimerPhase =
  | 'loading'
  | 'unavailable'
  | 'idle'
  | 'running'
  | 'paused'
  | 'saving'
  | 'overlap'
  | 'saveFailed'
  | 'completed';

export interface StartOptions {
  preset: TimerPreset;
  subjectId: string | null;
  topicId: string | null;
}

export interface UseTimerResult {
  phase: TimerPhase;
  run: TimerRun | null;
  remainingMs: number;
  /** Stored sessions the finished run overlaps ('overlap' phase only). */
  conflicts: TimerConflict[];
  /** The last action, save or load failure, in words for the user. */
  error: string | null;
  start: (options: StartOptions) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  reset: () => Promise<void>;
  /** Saves a finished run although it overlaps other sessions. */
  keep: () => Promise<void>;
  /** Drops a finished run without saving it. */
  discard: () => Promise<void>;
  /** Tries the failed save, or the failed load, again. */
  retry: () => Promise<void>;
  dismiss: () => Promise<void>;
}

/** Why the finished run `runId` is not saved yet. */
type Unsaved =
  | { runId: string; reason: 'overlap'; conflicts: TimerConflict[] }
  | { runId: string; reason: 'failed' };

export function useTimer(): UseTimerResult {
  const [run, setRun] = useState<TimerRun | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [watchFailed, setWatchFailed] = useState(false);
  const [watchAttempt, setWatchAttempt] = useState(0);

  useEffect(
    () =>
      watchTimerState(
        getDb(),
        (next) => {
          setNow(Date.now());
          setRun(next);
          setWatchFailed(false);
        },
        (err) => {
          setWatchFailed(true);
          setError(userMessage(err, 'The timer could not be loaded.'));
        },
      ),
    [watchAttempt],
  );

  const state = toTimerState(run ?? null);
  const runId = run?.startedAtUtc ?? null;
  const running = state.status === 'running';
  const expired = isTimerExpired(state, now);
  const blocker = unsaved !== null && unsaved.runId === runId ? unsaved : null;

  const ticking = running && !expired;
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 1000);
    // Background tabs throttle intervals, so catch up as soon as we are visible.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ticking, runId]);

  const complete = useCallback(async (startedAtUtc: string, keepOverlap: boolean) => {
    try {
      const result = await completeTimerRun(getDb(), {
        startedAtUtc,
        nowMs: Date.now(),
        keepOverlap,
      });
      setError(null);
      // 'none' means the run is not over by the current clock: re-read it.
      setNow(Date.now());
      setUnsaved(
        result.status === 'overlap'
          ? { runId: startedAtUtc, reason: 'overlap', conflicts: result.conflicts }
          : null,
      );
    } catch (err) {
      setUnsaved({ runId: startedAtUtc, reason: 'failed' });
      setError(userMessage(err, 'Your session could not be saved.'));
    }
  }, []);

  useEffect(() => {
    if (expired && runId !== null) void complete(runId, false);
  }, [expired, runId, complete]);

  const busy = useRef(false);
  /** Runs one user action at a time and reports its failure. */
  const act = useCallback(async (failure: string, action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
      setError(null);
    } catch (err) {
      setError(userMessage(err, failure));
    } finally {
      busy.current = false;
      setNow(Date.now());
    }
  }, []);

  const start = useCallback(
    ({ preset, subjectId, topicId }: StartOptions) =>
      act('The timer could not be started.', async () => {
        await applyTimerAction(
          getDb(),
          { type: 'START', preset, nowMs: Date.now() },
          { subjectId, topicId, tz: runtimeTimezone() },
        );
      }),
    [act],
  );

  const pause = useCallback(
    () =>
      act('The timer could not be paused.', async () => {
        await applyTimerAction(getDb(), { type: 'PAUSE', nowMs: Date.now() });
      }),
    [act],
  );

  const resume = useCallback(
    () =>
      act('The timer could not be resumed.', async () => {
        await applyTimerAction(getDb(), { type: 'RESUME', nowMs: Date.now() });
      }),
    [act],
  );

  const reset = useCallback(
    () =>
      act('The timer could not be reset.', async () => {
        if (runId !== null) await discardTimerRun(getDb(), runId);
      }),
    [act, runId],
  );

  const dismiss = useCallback(
    () =>
      act('The timer could not be cleared.', async () => {
        if (runId !== null) await dismissTimerRun(getDb(), runId);
      }),
    [act, runId],
  );

  const keep = useCallback(async () => {
    if (runId !== null) await complete(runId, true);
  }, [complete, runId]);

  const retry = useCallback(async () => {
    setError(null);
    if (watchFailed) {
      setRun(undefined);
      setWatchFailed(false);
      setWatchAttempt((n) => n + 1);
    } else if (runId !== null) {
      await complete(runId, false);
    }
  }, [complete, runId, watchFailed]);

  let phase: TimerPhase;
  if (watchFailed) phase = 'unavailable';
  else if (run === undefined) phase = 'loading';
  else if (!expired) phase = state.status;
  else if (blocker === null) phase = 'saving';
  else phase = blocker.reason === 'overlap' ? 'overlap' : 'saveFailed';

  return {
    phase,
    run: run ?? null,
    remainingMs: remainingMs(state, now),
    conflicts: blocker?.reason === 'overlap' ? blocker.conflicts : [],
    error,
    start,
    pause,
    resume,
    reset,
    keep,
    discard: reset,
    retry,
    dismiss,
  };
}
