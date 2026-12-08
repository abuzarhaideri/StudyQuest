'use client';

/**
 * useTimer — React hook wrapping the pure timerReducer.
 *
 * Responsibilities:
 * - Manages the reducer state and 1-second display interval.
 * - Persists state to IndexedDB (saveTimerState / patchTimerState) on
 *   START, PAUSE and RESUME so the timer survives page reloads and
 *   background tabs (Requirements 5.1, 5.4).
 * - On mount: restores persisted state; if the restored targetEndMs has
 *   already passed, dispatches COMPLETE and creates exactly one session
 *   (Requirement 5.6).
 * - On RESET: clears the persisted record (Requirement 5.3).
 * - On expiry: dispatches COMPLETE and creates exactly one session via
 *   a ref guard (Requirements 5.5, 5.7).
 * - Timer session uses startedAt, presetMinutes and the subject/topic
 *   optionally supplied at start (Requirement 5.5).
 */

import { useCallback, useEffect, useReducer, useRef } from 'react';
import type { TimerPreset } from '@studyquest/shared';
import { addSession } from '@/lib/db/sessions';
import { runtimeTimezone } from '@/lib/db/dayKey';
import { getDb } from '@/lib/db/db';
import {
  IDLE_STATE,
  timerReducer,
  isTimerExpired,
  restoreTimerState,
  persistTimerState,
  type TimerState,
} from '../timerReducer';
import { clearTimerState } from '@/lib/db/timerState';

export interface UseTimerOptions {
  /** Subject to link to the auto-created session on completion. */
  subjectId?: string | null;
  topicId?: string | null;
}

export interface UseTimerResult {
  state: TimerState;
  /** Current remaining milliseconds (re-computed on each render tick). */
  remainingMs: number;
  start: (preset: TimerPreset) => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  dismiss: () => void;
}

export function useTimer(options: UseTimerOptions = {}): UseTimerResult {
  const [state, dispatch] = useReducer(timerReducer, { ...IDLE_STATE });

  /**
   * Ref guard so session creation fires exactly once per run, even if the
   * completion condition is evaluated multiple times (Requirements 5.5, 5.7).
   */
  const sessionCreatedRef = useRef(false);

  /**
   * Ref to track options without causing effect re-runs — start-time
   * options are captured when the timer starts.
   */
  const optionsRef = useRef(options);
  optionsRef.current = options;

  /**
   * Ref to hold the current state without stale closures in effects.
   */
  const stateRef = useRef(state);
  stateRef.current = state;

  // -------------------------------------------------------------------------
  // Session creation helper — exactly one session per completed run
  // -------------------------------------------------------------------------
  const createTimerSession = useCallback(
    async (completedState: TimerState) => {
      if (sessionCreatedRef.current) return; // already created
      sessionCreatedRef.current = true;

      const db = getDb();
      const startedAt = completedState.startedAt ?? Date.now();
      const durationMin = completedState.presetMinutes;
      const tz = runtimeTimezone();

      try {
        await addSession(db, {
          startedAtUtc: new Date(startedAt).toISOString(),
          durationMin,
          subjectId: optionsRef.current.subjectId ?? null,
          topicId: optionsRef.current.topicId ?? null,
          tz,
          source: 'timer',
        });
      } catch {
        // Overlap or other DB error — session was not created.
        // We still mark the timer as completed to avoid duplicate attempts.
      }

      // Clear the persisted timer state.
      await clearTimerState(db);
    },
    [],
  );

  // -------------------------------------------------------------------------
  // Restore on mount
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;

    async function restore() {
      const db = getDb();
      const repo = { db };
      const restored = await restoreTimerState(repo);

      if (cancelled) return;

      // Check if the restored running timer has already expired.
      const now = Date.now();
      if (
        restored.status === 'running' &&
        restored.targetEndMs !== null &&
        now >= restored.targetEndMs
      ) {
        // Expired while away: complete immediately (Requirement 5.6).
        const completedState = timerReducer(restored, { type: 'COMPLETE', nowMs: now });
        dispatch({ type: 'RESTORE', savedState: completedState });
        await createTimerSession(restored);
        return;
      }

      if (restored.status !== 'idle') {
        dispatch({ type: 'RESTORE', savedState: restored });
      }
    }

    void restore();
    return () => { cancelled = true; };
    // mount-only: intentionally no deps — restore runs once on mount
  }, []);

  // -------------------------------------------------------------------------
  // 1-second display interval + expiry check
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (state.status !== 'running') return;

    const interval = setInterval(() => {
      const now = Date.now();
      const current = stateRef.current;

      if (isTimerExpired(current, now)) {
        // Dispatch COMPLETE (idempotent in reducer).
        dispatch({ type: 'COMPLETE', nowMs: now });
        // Create exactly one session.
        void createTimerSession(current);
      } else {
        // Force a re-render to update the countdown display.
        // We use a no-op dispatch trick via RESTORE with current state,
        // but that would loop. Instead we rely on forceRender below.
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [state.status, createTimerSession]);

  // -------------------------------------------------------------------------
  // Force re-render every second while running (for countdown display).
  // -------------------------------------------------------------------------
  const [, setTick] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (state.status !== 'running') return;
    const id = setInterval(() => setTick(), 1000);
    return () => clearInterval(id);
  }, [state.status]);

  // -------------------------------------------------------------------------
  // Remaining ms (computed fresh on every render).
  // -------------------------------------------------------------------------
  function computeRemainingMs(): number {
    if (state.status === 'idle' || state.status === 'completed') return 0;
    if (state.targetEndMs === null) return 0;
    if (state.status === 'paused' && state.pausedAt !== null) {
      return Math.max(0, state.targetEndMs - state.pausedAt);
    }
    return Math.max(0, state.targetEndMs - Date.now());
  }

  // -------------------------------------------------------------------------
  // Public actions
  // -------------------------------------------------------------------------
  const start = useCallback(
    (preset: TimerPreset) => {
      sessionCreatedRef.current = false; // reset guard for new run
      const now = Date.now();
      dispatch({ type: 'START', preset, nowMs: now });

      // Persist the new running state.
      const newState = timerReducer({ ...IDLE_STATE }, { type: 'START', preset, nowMs: now });
      const db = getDb();
      void persistTimerState(newState, { db });
    },
    [],
  );

  const pause = useCallback(() => {
    if (state.status !== 'running') return;
    const now = Date.now();
    dispatch({ type: 'PAUSE', nowMs: now });

    const newState = timerReducer(stateRef.current, { type: 'PAUSE', nowMs: now });
    const db = getDb();
    void persistTimerState(newState, { db });
  }, [state.status]);

  const resume = useCallback(() => {
    if (state.status !== 'paused') return;
    const now = Date.now();
    dispatch({ type: 'RESUME', nowMs: now });

    const newState = timerReducer(stateRef.current, { type: 'RESUME', nowMs: now });
    const db = getDb();
    void persistTimerState(newState, { db });
  }, [state.status]);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
    sessionCreatedRef.current = false;
    const db = getDb();
    void clearTimerState(db);
  }, []);

  const dismiss = useCallback(() => {
    // Returns to idle after completion (Requirement 5.8).
    dispatch({ type: 'RESET' });
    sessionCreatedRef.current = false;
  }, []);

  return {
    state,
    remainingMs: computeRemainingMs(),
    start,
    pause,
    resume,
    reset,
    dismiss,
  };
}
