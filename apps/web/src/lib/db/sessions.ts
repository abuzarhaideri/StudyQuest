/**
 * Session repository (Requirements 3.1, 3.3–3.6, 3.8).
 *
 * - `tz`/`dayLocal` are derived once at insert from the start instant
 *   and never auto-rewritten (Day Identity Policy; 3.3, 3.11).
 * - All writes are atomic Dexie transactions (3.6).
 * - Manual sessions are rejected on overlap; the conflicting session
 *   id is surfaced (3.8, 3.9).
 */

import type { StudyQuestDatabase } from './db';
import { localDayOf, runtimeTimezone } from './dayKey';
import { RepositoryError, SessionOverlapError } from './errors';
import type { SessionInput, SessionSource, StudySession } from './schema';

export type { SessionInput };

export interface SessionPatch {
  startedAtUtc?: string;
  durationMin?: number;
  subjectId?: string | null;
  topicId?: string | null;
  subjectNameSnapshot?: string | null;
  topicNameSnapshot?: string | null;
  source?: SessionSource;
}

export interface SessionQuery {
  /** Inclusive lower 'YYYY-MM-DD' local-day bound. */
  fromDay?: string;
  /** Inclusive upper 'YYYY-MM-DD' local-day bound. */
  toDay?: string;
  subjectId?: string;
}

function assertIsoUtc(value: string, field: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new RepositoryError(
      `${field} must be a valid ISO-8601 timestamp.`,
      'VALIDATION',
    );
  }
  return d;
}

function assertPositiveDuration(durationMin: number): void {
  if (!Number.isFinite(durationMin) || durationMin <= 0) {
    throw new RepositoryError(
      'durationMin must be a positive number of minutes.',
      'VALIDATION',
    );
  }
}

function sessionEnd(session: Pick<StudySession, 'startedAtUtc' | 'durationMin'>): Date {
  return new Date(
    new Date(session.startedAtUtc).getTime() + session.durationMin * 60_000,
  );
}

/** Sessions whose UTC interval overlaps [start, start + durationMin). */
export async function findConflicts(
  db: StudyQuestDatabase,
  startedAtUtc: string,
  durationMin: number,
  excludeId?: string,
): Promise<StudySession[]> {
  assertIsoUtc(startedAtUtc, 'startedAtUtc');
  assertPositiveDuration(durationMin);
  const newStart = new Date(startedAtUtc);
  const newEnd = new Date(newStart.getTime() + durationMin * 60_000);
  const candidates = await db.sessions
    .where('startedAtUtc')
    .below(newEnd.toISOString())
    .toArray();
  return candidates.filter((s) => {
    if (s.id === excludeId) return false;
    const end = sessionEnd(s);
    return end > newStart; // started before newEnd && ends after newStart
  });
}

async function checkReferences(
  db: StudyQuestDatabase,
  subjectId: string | null | undefined,
  topicId: string | null | undefined,
): Promise<void> {
  if (subjectId != null) {
    const subject = await db.subjects.get(subjectId);
    if (!subject) {
      throw new RepositoryError(`Subject ${subjectId} does not exist.`, 'VALIDATION');
    }
  }
  if (topicId != null) {
    const topic = await db.topics.get(topicId);
    if (!topic) {
      throw new RepositoryError(`Topic ${topicId} does not exist.`, 'VALIDATION');
    }
    if (subjectId != null && topic.subjectId !== subjectId) {
      throw new RepositoryError(
        'The selected topic does not belong to the selected subject.',
        'VALIDATION',
      );
    }
  }
}

/**
 * Creates a session. `tz` defaults to the runtime timezone; `dayLocal`
 * is derived and stored immutably (3.3). The whole write (reference
 * check + overlap check + insert) is one atomic transaction (3.6).
 */
export async function addSession(
  db: StudyQuestDatabase,
  input: SessionInput,
): Promise<StudySession> {
  const start = assertIsoUtc(input.startedAtUtc, 'startedAtUtc');
  assertPositiveDuration(input.durationMin);
  const tz = input.tz ?? runtimeTimezone();
  // Validates tz and derives the immutable day key.
  const dayLocal = localDayOf(start.toISOString(), tz);

  return db.transaction(
    'rw',
    db.sessions,
    db.subjects,
    db.topics,
    async () => {
      await checkReferences(db, input.subjectId, input.topicId);

      const conflicts = await findConflicts(
        db,
        start.toISOString(),
        input.durationMin,
      );
      if (conflicts.length > 0) {
        throw new SessionOverlapError(conflicts[0].id);
      }

      const session: StudySession = {
        id: crypto.randomUUID(),
        startedAtUtc: start.toISOString(),
        durationMin: input.durationMin,
        subjectId: input.subjectId ?? null,
        topicId: input.topicId ?? null,
        subjectNameSnapshot: null,
        topicNameSnapshot: null,
        tz,
        dayLocal,
        source: input.source,
        createdAt: new Date().toISOString(),
      };
      await db.sessions.add(session);
      return session;
    },
  );
}

/**
 * Edits a session atomically. When `startedAtUtc`/`tz` change the
 * day key is re-derived (a deliberate edit, still stored immutably
 * thereafter). Nulled subject/topic references automatically receive
 * a name snapshot of the current entity so history stays readable
 * (4.3, 4.10).
 */
export async function updateSession(
  db: StudyQuestDatabase,
  id: string,
  patch: SessionPatch,
): Promise<StudySession> {
  if (patch.durationMin !== undefined) assertPositiveDuration(patch.durationMin);

  return db.transaction(
    'rw',
    db.sessions,
    db.subjects,
    db.topics,
    async () => {
      const existing = await db.sessions.get(id);
      if (!existing) {
        throw new RepositoryError(`Session ${id} does not exist.`, 'NOT_FOUND');
      }

      const startedAtUtc = patch.startedAtUtc ?? existing.startedAtUtc;
      const start = assertIsoUtc(startedAtUtc, 'startedAtUtc');
      const durationMin = patch.durationMin ?? existing.durationMin;

      // The timezone is immutable after creation; only the start
      // instant (a user edit) may shift the derived day key.
      const dayLocal = localDayOf(start.toISOString(), existing.tz);

      const subjectId = patch.subjectId === undefined ? existing.subjectId : patch.subjectId;
      const topicId = patch.topicId === undefined ? existing.topicId : patch.topicId;
      let subjectNameSnapshot =
        patch.subjectNameSnapshot === undefined
          ? existing.subjectNameSnapshot
          : patch.subjectNameSnapshot;
      let topicNameSnapshot =
        patch.topicNameSnapshot === undefined
          ? existing.topicNameSnapshot
          : patch.topicNameSnapshot;

      // Auto-snapshot names before nulling references (4.3).
      if (subjectId === null && existing.subjectId !== null && subjectNameSnapshot === null) {
        const subject = await db.subjects.get(existing.subjectId);
        subjectNameSnapshot = subject?.name ?? existing.subjectNameSnapshot;
      }
      if (topicId === null && existing.topicId !== null && topicNameSnapshot === null) {
        const topic = await db.topics.get(existing.topicId);
        topicNameSnapshot = topic?.name ?? existing.topicNameSnapshot;
      }

      await checkReferences(db, subjectId, topicId);

      if (
        start.getTime() !== new Date(existing.startedAtUtc).getTime() ||
        durationMin !== existing.durationMin
      ) {
        const conflicts = await findConflicts(
          db,
          start.toISOString(),
          durationMin,
          id,
        );
        if (conflicts.length > 0) {
          throw new SessionOverlapError(conflicts[0].id);
        }
      }

      const updated: StudySession = {
        ...existing,
        startedAtUtc: start.toISOString(),
        durationMin,
        subjectId,
        topicId,
        subjectNameSnapshot,
        topicNameSnapshot,
        dayLocal,
        source: patch.source ?? existing.source,
      };
      await db.sessions.put(updated);
      return updated;
    },
  );
}

export async function removeSession(
  db: StudyQuestDatabase,
  id: string,
): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const existing = await db.sessions.get(id);
    if (!existing) {
      throw new RepositoryError(`Session ${id} does not exist.`, 'NOT_FOUND');
    }
    await db.sessions.delete(id);
  });
}

/** Sessions whose stored day key equals `dayLocal` (3.5). */
export function sessionsByDay(
  db: StudyQuestDatabase,
  dayLocal: string,
): Promise<StudySession[]> {
  return db.sessions.where('dayLocal').equals(dayLocal).toArray();
}

/** Sessions within an inclusive local-day range and optional subject (3.5). */
export async function sessionsByRange(
  db: StudyQuestDatabase,
  query: SessionQuery,
): Promise<StudySession[]> {
  const { fromDay, toDay, subjectId } = query;
  if (fromDay && toDay && fromDay > toDay) {
    throw new RepositoryError('fromDay must not be after toDay.', 'VALIDATION');
  }
  const collection =
    fromDay && toDay
      ? db.sessions.where('dayLocal').between(fromDay, toDay, true, true)
      : fromDay
        ? db.sessions.where('dayLocal').aboveOrEqual(fromDay)
        : toDay
          ? db.sessions.where('dayLocal').belowOrEqual(toDay)
          : db.sessions.orderBy('dayLocal');

  const filtered = subjectId
    ? collection.filter((s) => s.subjectId === subjectId)
    : collection;
  return filtered.sortBy('startedAtUtc');
}

export function getSession(
  db: StudyQuestDatabase,
  id: string,
): Promise<StudySession | undefined> {
  return db.sessions.get(id);
}
