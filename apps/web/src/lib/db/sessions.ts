/**
 * Session repository (Requirements 3.1, 3.3–3.6, 3.8).
 *
 * - `tz`/`dayLocal` are derived once at insert from the start instant
 *   and never auto-rewritten (Day Identity Policy; 3.3, 3.11).
 * - All writes are atomic Dexie transactions (3.6).
 * - Overlapping sessions are rejected with an error naming the conflict (3.8).
 *   Only the timer completion may store one, after the user chose to (3.9).
 */

import { formatDay, formatTime } from '../calculations/format';
import type { StudyQuestDatabase } from './db';
import { EARLIEST_DAY, localDayOf, runtimeTimezone } from './dayKey';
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
  note?: string | null;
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
      'A session must last longer than zero minutes.',
      'VALIDATION',
    );
  }
}

function assertNotInFuture(start: Date, durationMin: number): void {
  if (start.getTime() + durationMin * 60_000 > Date.now()) {
    throw new RepositoryError('A session cannot end in the future.', 'VALIDATION');
  }
}

function assertSupportedDay(dayLocal: string): void {
  if (dayLocal < EARLIEST_DAY) {
    throw new RepositoryError('Dates before 2000 are not supported.', 'VALIDATION');
  }
}

export function normalizeNote(note: string | null | undefined): string | null {
  return note?.trim() || null;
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

/**
 * One-line label such as "Mon, Jan 15, 2024, 10:00 to 11:00 (Mathematics)", in the
 * session's own timezone. The end is rounded up to a whole minute so that a
 * session starting at the printed end time really does fit after it.
 */
export async function describeSession(
  db: StudyQuestDatabase,
  session: StudySession,
): Promise<string> {
  const subject = session.subjectId ? await db.subjects.get(session.subjectId) : null;
  const name = subject?.name ?? session.subjectNameSnapshot;
  const day = formatDay(localDayOf(session.startedAtUtc, session.tz));
  const start = formatTime(Date.parse(session.startedAtUtc), session.tz);
  const endMs = Math.ceil(sessionEnd(session).getTime() / 60_000) * 60_000;
  const end = formatTime(endMs, session.tz);
  return `${day}, ${start} to ${end} (${name ?? 'no subject'})`;
}

async function assertNoConflict(
  db: StudyQuestDatabase,
  start: Date,
  durationMin: number,
  excludeId?: string,
): Promise<void> {
  const [conflict] = await findConflicts(db, start.toISOString(), durationMin, excludeId);
  if (conflict) {
    throw new SessionOverlapError(conflict.id, await describeSession(db, conflict));
  }
}

async function checkReferences(
  db: StudyQuestDatabase,
  subjectId: string | null | undefined,
  topicId: string | null | undefined,
): Promise<void> {
  if (subjectId != null) {
    const subject = await db.subjects.get(subjectId);
    if (!subject) {
      throw new RepositoryError('The selected subject no longer exists.', 'VALIDATION');
    }
  }
  if (topicId != null) {
    const topic = await db.topics.get(topicId);
    if (!topic) {
      throw new RepositoryError('The selected topic no longer exists.', 'VALIDATION');
    }
    if (topic.subjectId !== subjectId) {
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
  assertNotInFuture(start, input.durationMin);
  const tz = input.tz ?? runtimeTimezone();
  // Validates tz and derives the immutable day key.
  const dayLocal = localDayOf(start.toISOString(), tz);
  assertSupportedDay(dayLocal);

  return db.transaction('rw', db.sessions, db.subjects, db.topics, async () => {
    await checkReferences(db, input.subjectId, input.topicId);

    await assertNoConflict(db, start, input.durationMin);

    const session: StudySession = {
      id: crypto.randomUUID(),
      startedAtUtc: start.toISOString(),
      durationMin: input.durationMin,
      subjectId: input.subjectId ?? null,
      topicId: input.topicId ?? null,
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
      note: normalizeNote(input.note),
      tz,
      dayLocal,
      source: input.source,
      createdAt: new Date().toISOString(),
    };
    await db.sessions.add(session);
    return session;
  });
}

/**
 * Edits a session atomically. Moving the start re-derives the day key in the
 * session's original timezone, which never changes.
 *
 * Snapshots mark names of DELETED subjects and topics (4.10): linking a live
 * subject or topic clears them, and passing null for an already detached
 * reference keeps them unless the snapshot itself is patched to null.
 */
export async function updateSession(
  db: StudyQuestDatabase,
  id: string,
  patch: SessionPatch,
): Promise<StudySession> {
  if (patch.durationMin !== undefined) assertPositiveDuration(patch.durationMin);

  return db.transaction('rw', db.sessions, db.subjects, db.topics, async () => {
    const existing = await db.sessions.get(id);
    if (!existing) {
      throw new RepositoryError('This session no longer exists.', 'NOT_FOUND');
    }

    const startedAtUtc = patch.startedAtUtc ?? existing.startedAtUtc;
    const start = assertIsoUtc(startedAtUtc, 'startedAtUtc');
    const durationMin = patch.durationMin ?? existing.durationMin;

    // The timezone is immutable after creation; only the start
    // instant (a user edit) may shift the derived day key.
    const dayLocal = localDayOf(start.toISOString(), existing.tz);

    const subjectId =
      patch.subjectId === undefined ? existing.subjectId : patch.subjectId;
    const topicId = patch.topicId === undefined ? existing.topicId : patch.topicId;
    const linksNewSubject = subjectId !== null && subjectId !== existing.subjectId;
    let subjectNameSnapshot =
      patch.subjectNameSnapshot === undefined
        ? existing.subjectNameSnapshot
        : patch.subjectNameSnapshot;
    if (subjectId !== null) subjectNameSnapshot = null;
    let topicNameSnapshot =
      patch.topicNameSnapshot === undefined
        ? existing.topicNameSnapshot
        : patch.topicNameSnapshot;
    if (topicId !== null || linksNewSubject) topicNameSnapshot = null;

    await checkReferences(db, subjectId, topicId);

    if (
      start.getTime() !== new Date(existing.startedAtUtc).getTime() ||
      durationMin !== existing.durationMin
    ) {
      assertNotInFuture(start, durationMin);
      assertSupportedDay(dayLocal);
      await assertNoConflict(db, start, durationMin, id);
    }

    const updated: StudySession = {
      ...existing,
      startedAtUtc: start.toISOString(),
      durationMin,
      subjectId,
      topicId,
      subjectNameSnapshot,
      topicNameSnapshot,
      note:
        patch.note === undefined ? (existing.note ?? null) : normalizeNote(patch.note),
      dayLocal,
      source: patch.source ?? existing.source,
    };
    await db.sessions.put(updated);
    return updated;
  });
}

export async function removeSession(db: StudyQuestDatabase, id: string): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const existing = await db.sessions.get(id);
    if (!existing) {
      throw new RepositoryError('This session no longer exists.', 'NOT_FOUND');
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
    throw new RepositoryError(
      'The start of the range must not be after its end.',
      'VALIDATION',
    );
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
