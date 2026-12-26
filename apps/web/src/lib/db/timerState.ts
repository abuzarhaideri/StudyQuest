/**
 * Focus-timer state repository (Requirements 5.1, 5.5-5.7, 15.6).
 *
 * The persisted record is a timestamp-based snapshot of the one active run.
 * It is the single source of truth: every tab reads it live and every change
 * is a transaction on it, so tabs, reloads and repeated events cannot
 * disagree. A corrupt record is discarded instead of producing a bogus
 * session (15.6).
 */

import { liveQuery } from 'dexie';
import { TIMER_PRESETS, isValidTimezone, type TimerPreset } from '@studyquest/shared';
import type { StudyQuestDatabase } from './db';
import { localDayOf, runtimeTimezone } from './dayKey';
import { RepositoryError } from './errors';
import type { StudySession, TimerState } from './schema';
import { describeSession, findConflicts } from './sessions';

/**
 * The stored run. The optional fields are not indexed, so records written
 * before they existed stay valid and need no Dexie version bump.
 */
export interface TimerRun extends TimerState {
  /** IANA timezone active when the run started (3.3). */
  tz?: string;
  /** Names kept when the linked subject or topic is deleted mid-run (4.10). */
  subjectNameSnapshot?: string | null;
  topicNameSnapshot?: string | null;
}

function isIso(value: string | null | undefined): value is string {
  return typeof value === 'string' && !Number.isNaN(new Date(value).getTime());
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

function isValidTimerState(record: TimerRun | undefined): record is TimerRun {
  if (
    record == null ||
    record.id !== 'active' ||
    !TIMER_PRESETS.includes(record.presetMin) ||
    !isIso(record.startedAtUtc) ||
    !isIso(record.targetEndUtc) ||
    (record.pausedAtUtc !== null && !isIso(record.pausedAtUtc)) ||
    (record.subjectId !== null && typeof record.subjectId !== 'string') ||
    (record.topicId !== null && typeof record.topicId !== 'string') ||
    (record.completedSessionId !== null &&
      typeof record.completedSessionId !== 'string') ||
    (record.tz !== undefined && !isValidTimezone(record.tz)) ||
    !isOptionalString(record.subjectNameSnapshot) ||
    !isOptionalString(record.topicNameSnapshot)
  ) {
    return false;
  }
  // Pauses only ever push the target end later.
  const startedAt = Date.parse(record.startedAtUtc);
  const targetEnd = Date.parse(record.targetEndUtc);
  if (targetEnd - startedAt < record.presetMin * 60_000) return false;
  if (record.pausedAtUtc === null) return true;
  const pausedAt = Date.parse(record.pausedAtUtc);
  return pausedAt >= startedAt && pausedAt <= targetEnd;
}

export interface TimerStartInput {
  presetMin: TimerPreset;
  startedAtUtc: string;
  targetEndUtc: string;
  subjectId?: string | null;
  topicId?: string | null;
  /** Timezone active at the start; defaults to the runtime timezone. */
  tz?: string;
}

/** Starts (or replaces) the active run. */
export async function saveTimerState(
  db: StudyQuestDatabase,
  input: TimerStartInput,
): Promise<TimerRun> {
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
  const run: TimerRun = {
    id: 'active',
    presetMin: input.presetMin,
    startedAtUtc: new Date(input.startedAtUtc).toISOString(),
    pausedAtUtc: null,
    targetEndUtc: new Date(input.targetEndUtc).toISOString(),
    subjectId: input.subjectId ?? null,
    topicId: input.topicId ?? null,
    completedSessionId: null,
    updatedAt: new Date().toISOString(),
    tz: input.tz ?? runtimeTimezone(),
  };
  await db.timerState.put(run);
  return run;
}

/**
 * Reads the active timer state. A structurally invalid (corrupted)
 * record is discarded — removed — and null is returned (15.6).
 */
export async function getTimerState(db: StudyQuestDatabase): Promise<TimerRun | null> {
  const record = await db.timerState.get('active');
  if (record === undefined) return null;
  if (isValidTimerState(record)) return record;
  await db.timerState.delete('active');
  return null;
}

/**
 * Calls `onChange` with the active run now and after every change, including
 * changes made by other tabs. Returns the unsubscribe function.
 */
export function watchTimerState(
  db: StudyQuestDatabase,
  onChange: (run: TimerRun | null) => void,
  onError: (error: unknown) => void,
): () => void {
  // Discards a corrupt record, which a live query may not do because it cannot
  // write, and reports a missing IndexedDB, about which live queries are silent.
  getTimerState(db).catch(onError);
  const subscription = liveQuery(async () => {
    const record = await db.timerState.get('active');
    return isValidTimerState(record) ? record : null;
  }).subscribe({ next: onChange, error: onError });
  return () => subscription.unsubscribe();
}

/** Runs a read-decide-write step on the active run as one transaction. */
export function withTimerState<T>(
  db: StudyQuestDatabase,
  step: (run: TimerRun | null) => Promise<T>,
): Promise<T> {
  return db.transaction('rw', db.timerState, async () => step(await getTimerState(db)));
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
): Promise<TimerRun> {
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
    const updated: TimerRun = {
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

export interface TimerConflict {
  id: string;
  /** Human-readable date, time and subject of the stored session. */
  label: string;
}

export type TimerCompletion =
  /** The run's session is stored (now, or by an earlier observer). */
  | { status: 'saved'; sessionId: string }
  /** Nothing was stored: the user has to keep or discard the session (3.9). */
  | { status: 'overlap'; conflicts: TimerConflict[] }
  /** The run is gone, replaced, paused or not finished yet. */
  | { status: 'none' };

/**
 * Turns the finished run into exactly one session (5.5-5.7).
 *
 * The session and `completedSessionId` are written in one transaction, so
 * however many tabs, reloads or repeated effects call this, the first caller
 * creates the session and the rest only see its id. `startedAtUtc` identifies
 * the run the caller is looking at; another run is left alone.
 */
export function completeTimerRun(
  db: StudyQuestDatabase,
  options: { startedAtUtc: string; nowMs: number; keepOverlap?: boolean },
): Promise<TimerCompletion> {
  return db.transaction(
    'rw',
    db.timerState,
    db.sessions,
    db.subjects,
    db.topics,
    async (): Promise<TimerCompletion> => {
      const run = await getTimerState(db);
      if (!run || run.startedAtUtc !== options.startedAtUtc) return { status: 'none' };
      if (run.completedSessionId !== null) {
        return { status: 'saved', sessionId: run.completedSessionId };
      }
      if (run.pausedAtUtc !== null || options.nowMs < Date.parse(run.targetEndUtc)) {
        return { status: 'none' };
      }

      if (!options.keepOverlap) {
        const conflicts = await findConflicts(db, run.startedAtUtc, run.presetMin);
        if (conflicts.length > 0) {
          const labelled: TimerConflict[] = [];
          for (const conflict of conflicts) {
            labelled.push({
              id: conflict.id,
              label: await describeSession(db, conflict),
            });
          }
          return { status: 'overlap', conflicts: labelled };
        }
      }

      // A link that no longer resolves must not cost the user the session.
      const subject = run.subjectId ? await db.subjects.get(run.subjectId) : undefined;
      const topic = run.topicId ? await db.topics.get(run.topicId) : undefined;
      const tz = run.tz ?? runtimeTimezone();
      const session: StudySession = {
        id: crypto.randomUUID(),
        startedAtUtc: run.startedAtUtc,
        durationMin: run.presetMin,
        subjectId: subject?.id ?? null,
        topicId: topic && topic.subjectId === subject?.id ? topic.id : null,
        subjectNameSnapshot: subject ? null : (run.subjectNameSnapshot ?? null),
        topicNameSnapshot: topic ? null : (run.topicNameSnapshot ?? null),
        note: null,
        tz,
        dayLocal: localDayOf(run.startedAtUtc, tz),
        source: 'timer',
        createdAt: new Date().toISOString(),
      };
      await db.sessions.add(session);
      await patchTimerState(db, { completedSessionId: session.id });
      return { status: 'saved', sessionId: session.id };
    },
  );
}

/**
 * Drops the given run if it has not produced a session (reset 5.3, discard 3.9).
 * A run another tab already saved stays, so the user learns it was saved.
 */
export function discardTimerRun(
  db: StudyQuestDatabase,
  startedAtUtc: string,
): Promise<void> {
  return withTimerState(db, async (run) => {
    if (run?.startedAtUtc === startedAtUtc && run.completedSessionId === null) {
      await clearTimerState(db);
    }
  });
}

/** Acknowledges a saved run, returning the timer to preset selection (5.8). */
export function dismissTimerRun(
  db: StudyQuestDatabase,
  startedAtUtc: string,
): Promise<void> {
  return withTimerState(db, async (run) => {
    if (run?.startedAtUtc === startedAtUtc && run.completedSessionId !== null) {
      await clearTimerState(db);
    }
  });
}

/** Removes the active run unconditionally. */
export async function clearTimerState(db: StudyQuestDatabase): Promise<void> {
  await db.timerState.delete('active');
}
