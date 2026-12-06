/**
 * Focus-timer state repository (Requirements 5.1, 5.5–5.7, 15.6).
 *
 * The persisted record is a timestamp-based snapshot (start, pausedAt,
 * targetEnd, completedSessionId). A structurally corrupt record is
 * discarded (returns null and is removed) instead of producing a
 * bogus session (15.6).
 */

import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import type { StudyQuestDatabase } from './db';
import { RepositoryError } from './errors';
import type { TimerState } from './schema';

function isIso(value: string | null | undefined): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
}

function isValidTimerState(record: TimerState | undefined): record is TimerState {
  return (
    record != null &&
    record.id === 'active' &&
    TIMER_PRESETS.includes(record.presetMin) &&
    isIso(record.startedAtUtc) &&
    isIso(record.targetEndUtc) &&
    (record.pausedAtUtc === null || isIso(record.pausedAtUtc)) &&
    (record.subjectId === null || typeof record.subjectId === 'string') &&
    (record.topicId === null || typeof record.topicId === 'string') &&
    (record.completedSessionId === null ||
      typeof record.completedSessionId === 'string')
  );
}

export interface TimerStartInput {
  presetMin: TimerPreset;
  startedAtUtc: string;
  targetEndUtc: string;
  subjectId?: string | null;
  topicId?: string | null;
}

/** Starts (or replaces) the active run. */
export async function saveTimerState(
  db: StudyQuestDatabase,
  input: TimerStartInput,
): Promise<TimerState> {
  if (!TIMER_PRESETS.includes(input.presetMin)) {
    throw new RepositoryError(
      `presetMin must be one of: ${TIMER_PRESETS.join(', ')}.`,
      'VALIDATION',
    );
  }
  if (!isIso(input.startedAtUtc) || !isIso(input.targetEndUtc)) {
    throw new RepositoryError(
      'startedAtUtc and targetEndUtc must be valid ISO-8601 timestamps.',
      'VALIDATION',
    );
  }
  const state: TimerState = {
    id: 'active',
    presetMin: input.presetMin,
    startedAtUtc: new Date(input.startedAtUtc).toISOString(),
    pausedAtUtc: null,
    targetEndUtc: new Date(input.targetEndUtc).toISOString(),
    subjectId: input.subjectId ?? null,
    topicId: input.topicId ?? null,
    completedSessionId: null,
    updatedAt: new Date().toISOString(),
  };
  await db.timerState.put(state);
  return state;
}

/**
 * Reads the active timer state. A structurally invalid (corrupted)
 * record is discarded — removed — and null is returned (15.6).
 */
export async function getTimerState(
  db: StudyQuestDatabase,
): Promise<TimerState | null> {
  const record = await db.timerState.get('active');
  if (record === undefined) return null;
  if (isValidTimerState(record)) return record;
  await db.timerState.delete('active');
  return null;
}

/** Applies a partial update (pause/resume/complete) with validation. */
export async function patchTimerState(
  db: StudyQuestDatabase,
  patch: Partial<
    Pick<
      TimerState,
      'pausedAtUtc' | 'targetEndUtc' | 'completedSessionId' | 'subjectId' | 'topicId'
    >
  >,
): Promise<TimerState> {
  return db.transaction('rw', db.timerState, async () => {
    const current = await getTimerState(db);
    if (!current) {
      throw new RepositoryError('No active timer run.', 'NOT_FOUND');
    }
    if (
      patch.pausedAtUtc !== undefined &&
      patch.pausedAtUtc !== null &&
      !isIso(patch.pausedAtUtc)
    ) {
      throw new RepositoryError(
        'pausedAtUtc must be a valid ISO-8601 timestamp or null.',
        'VALIDATION',
      );
    }
    if (patch.targetEndUtc !== undefined && !isIso(patch.targetEndUtc)) {
      throw new RepositoryError(
        'targetEndUtc must be a valid ISO-8601 timestamp.',
        'VALIDATION',
      );
    }
    const updated: TimerState = {
      ...current,
      ...patch,
      pausedAtUtc:
        patch.pausedAtUtc === undefined
          ? current.pausedAtUtc
          : patch.pausedAtUtc === null
            ? null
            : new Date(patch.pausedAtUtc).toISOString(),
      targetEndUtc:
        patch.targetEndUtc === undefined
          ? current.targetEndUtc
          : new Date(patch.targetEndUtc).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (!isValidTimerState(updated)) {
      throw new RepositoryError(
        'Timer patch would produce an invalid state.',
        'VALIDATION',
      );
    }
    await db.timerState.put(updated);
    return updated;
  });
}

/** Reset: discards the run without creating a session (5.3, 5.8). */
export async function clearTimerState(db: StudyQuestDatabase): Promise<void> {
  await db.timerState.delete('active');
}
