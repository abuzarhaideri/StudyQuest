/**
 * Focus-timer state machine: idle -> running <-> paused -> completed -> idle
 * (Requirements 5.1-5.8).
 *
 * The reducer is pure and works on timestamps only, so reloads and throttled
 * background tabs cannot drift the countdown. `applyTimerAction` runs it
 * against the stored run inside one transaction.
 */

import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import type { StudyQuestDatabase } from '../../lib/db/db';
import {
  patchTimerState,
  saveTimerState,
  withTimerState,
  type TimerRun,
} from '../../lib/db/timerState';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface TimerState {
  status: TimerStatus;
  presetMinutes: number;
  startedAt: number | null; // Unix epoch ms
  pausedAt: number | null; // Unix epoch ms
  totalPausedMs: number;
  targetEndMs: number | null; // startedAt + preset + totalPausedMs
}

export type TimerAction =
  | { type: 'START'; preset: TimerPreset; nowMs: number }
  | { type: 'PAUSE'; nowMs: number }
  | { type: 'RESUME'; nowMs: number }
  | { type: 'RESET' }
  | { type: 'COMPLETE'; nowMs: number }
  | { type: 'RESTORE'; savedState: TimerState };

export const IDLE_STATE: TimerState = {
  status: 'idle',
  presetMinutes: 0,
  startedAt: null,
  pausedAt: null,
  totalPausedMs: 0,
  targetEndMs: null,
};

/** Returns the next state, or the same object when the action does not apply. */
export function timerReducer(state: TimerState, action: TimerAction): TimerState {
  switch (action.type) {
    case 'START': {
      // An active run is never replaced by a second start (double click,
      // another tab): that would silently throw away its study time.
      if (state.status === 'running' || state.status === 'paused') return state;
      if (!TIMER_PRESETS.includes(action.preset)) return state;
      return {
        status: 'running',
        presetMinutes: action.preset,
        startedAt: action.nowMs,
        pausedAt: null,
        totalPausedMs: 0,
        targetEndMs: action.nowMs + action.preset * 60_000,
      };
    }

    case 'PAUSE': {
      if (state.status !== 'running') return state;
      // The countdown already ended, so there is nothing left to pause.
      if (isTimerExpired(state, action.nowMs)) {
        return timerReducer(state, { type: 'COMPLETE', nowMs: action.nowMs });
      }
      return {
        ...state,
        status: 'paused',
        // Guards against a device clock that was set back mid-run.
        pausedAt: Math.max(action.nowMs, state.startedAt ?? action.nowMs),
      };
    }

    case 'RESUME': {
      if (state.status !== 'paused') return state;
      if (state.pausedAt === null || state.targetEndMs === null) return state;
      const pausedDuration = Math.max(0, action.nowMs - state.pausedAt);
      return {
        ...state,
        status: 'running',
        pausedAt: null,
        totalPausedMs: state.totalPausedMs + pausedDuration,
        targetEndMs: state.targetEndMs + pausedDuration,
      };
    }

    case 'RESET':
      return { ...IDLE_STATE };

    case 'COMPLETE': {
      if (state.status === 'completed' || state.status === 'idle') return state;
      return { ...state, status: 'completed', pausedAt: null };
    }

    case 'RESTORE': {
      const saved = action.savedState;
      return isValidRestoredState(saved) ? { ...saved } : { ...IDLE_STATE };
    }

    default:
      return state;
  }
}

/** Remaining countdown in ms, never negative; frozen while paused. */
export function remainingMs(state: TimerState, nowMs: number): number {
  if (state.status === 'idle' || state.status === 'completed') return 0;
  if (state.targetEndMs === null) return 0;
  const reference =
    state.status === 'paused' && state.pausedAt !== null ? state.pausedAt : nowMs;
  return Math.max(0, state.targetEndMs - reference);
}

/** True when a running countdown has reached its target end. */
export function isTimerExpired(state: TimerState, nowMs: number): boolean {
  if (state.status !== 'running' || state.targetEndMs === null) return false;
  return nowMs >= state.targetEndMs;
}

function isValidRestoredState(s: unknown): s is TimerState {
  if (s === null || typeof s !== 'object') return false;
  const t = s as Record<string, unknown>;
  const validStatuses: TimerStatus[] = ['idle', 'running', 'paused', 'completed'];
  if (!validStatuses.includes(t['status'] as TimerStatus)) return false;
  if (typeof t['presetMinutes'] !== 'number') return false;
  if (typeof t['totalPausedMs'] !== 'number') return false;
  if (t['pausedAt'] !== null && typeof t['pausedAt'] !== 'number') return false;
  if (t['status'] === 'idle') return true;
  return Number.isFinite(t['startedAt']) && Number.isFinite(t['targetEndMs']);
}

/** The reducer state of a stored run (idle when there is none). */
export function toTimerState(run: TimerRun | null): TimerState {
  if (run === null) return IDLE_STATE;
  const startedAt = Date.parse(run.startedAtUtc);
  const targetEndMs = Date.parse(run.targetEndUtc);
  let status: TimerStatus = 'running';
  if (run.completedSessionId !== null) status = 'completed';
  else if (run.pausedAtUtc !== null) status = 'paused';
  return timerReducer(IDLE_STATE, {
    type: 'RESTORE',
    savedState: {
      status,
      presetMinutes: run.presetMin,
      startedAt,
      pausedAt: run.pausedAtUtc === null ? null : Date.parse(run.pausedAtUtc),
      totalPausedMs: targetEndMs - startedAt - run.presetMin * 60_000,
      targetEndMs,
    },
  });
}

export interface TimerLinks {
  subjectId?: string | null;
  topicId?: string | null;
  tz?: string;
}

/**
 * Applies a start, pause or resume to the stored run in one transaction and
 * returns the resulting state. Deciding on the stored run, not on what this
 * tab last rendered, keeps stale tabs from corrupting it. A 'completed' result
 * means the countdown is over: the caller must run the completion.
 */
export function applyTimerAction(
  db: StudyQuestDatabase,
  action: Extract<TimerAction, { type: 'START' | 'PAUSE' | 'RESUME' }>,
  links: TimerLinks = {},
): Promise<TimerState> {
  return withTimerState(db, async (run) => {
    const state = toTimerState(run);
    const next = timerReducer(state, action);
    if (next === state || next.startedAt === null || next.targetEndMs === null) {
      return next;
    }
    if (action.type === 'START') {
      await saveTimerState(db, {
        presetMin: action.preset,
        startedAtUtc: new Date(next.startedAt).toISOString(),
        targetEndUtc: new Date(next.targetEndMs).toISOString(),
        ...links,
      });
    } else if (next.status !== 'completed') {
      await patchTimerState(db, {
        pausedAtUtc:
          next.pausedAt === null ? null : new Date(next.pausedAt).toISOString(),
        targetEndUtc: new Date(next.targetEndMs).toISOString(),
      });
    }
    return next;
  });
}
