/**
 * Integration tests for session CRUD, overlap detection, subject/topic CRUD,
 * duplicate-name rejection, and the deleteWithSnapshots policies
 * (Requirements 3.1, 3.2, 3.5, 3.8, 4.1–4.3, 4.9, 4.10).
 *
 * Validates: Requirements 3.1, 3.5, 3.8, 4.1, 4.2, 4.3, 4.9, 4.10
 */

import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import {
  addSession,
  addSubject,
  addTopic,
  deleteSubjectWithSnapshots,
  deleteTopicWithSnapshots,
  findConflicts,
  removeSession,
  sessionsByRange,
  updateSession,
  updateSubject,
  updateTopic,
} from '../../apps/web/src/lib/db/index';
import {
  DuplicateNameError,
  RepositoryError,
  SessionOverlapError,
} from '../../apps/web/src/lib/db/errors';
import { createTestDb } from './helpers/testDb';

let db: StudyQuestDatabase;

beforeEach(() => {
  db = createTestDb();
});

afterEach(async () => {
  await db.delete();
});

// ─── Session CRUD ────────────────────────────────────────────────────────────

describe('Session CRUD', () => {
  it('creates a session and retrieves it via range query (3.1, 3.5)', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    expect(session.id).toBeTruthy();
    expect(session.durationMin).toBe(60);
    expect(session.source).toBe('manual');

    const range = await sessionsByRange(db, {
      fromDay: '2024-06-01',
      toDay: '2024-06-01',
    });
    expect(range.length).toBe(1);
    expect(range[0]!.id).toBe(session.id);
  });

  it('rejects sessions with non-positive duration (3.2)', async () => {
    await expect(
      addSession(db, {
        startedAtUtc: '2024-06-01T08:00:00Z',
        durationMin: 0,
        source: 'manual',
      }),
    ).rejects.toBeInstanceOf(RepositoryError);

    await expect(
      addSession(db, {
        startedAtUtc: '2024-06-01T08:00:00Z',
        durationMin: -10,
        source: 'manual',
      }),
    ).rejects.toBeInstanceOf(RepositoryError);

    expect(await db.sessions.count()).toBe(0);
  });

  it('updates a session and returns the updated record (3.4)', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    const updated = await updateSession(db, session.id, { durationMin: 90 });
    expect(updated.durationMin).toBe(90);
    expect(updated.id).toBe(session.id);
  });

  it('deletes a session and confirms removal (3.4)', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    await removeSession(db, session.id);
    expect(await db.sessions.count()).toBe(0);
  });
});

describe('Session validation, notes and links', () => {
  it('rejects a session ending in the future, on create and on edit (3.2)', async () => {
    const inFuture = new Date(Date.now() - 10 * 60_000).toISOString();
    await expect(
      addSession(db, { startedAtUtc: inFuture, durationMin: 30, source: 'manual' }),
    ).rejects.toThrow(/future/);
    const past = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      source: 'manual',
    });
    await expect(updateSession(db, past.id, { startedAtUtc: inFuture })).rejects.toThrow(
      /future/,
    );
    expect((await db.sessions.toArray()).map((s) => s.startedAtUtc)).toEqual([
      past.startedAtUtc,
    ]);
  });

  it('rejects days before 2000, on create and on edit', async () => {
    const input = { durationMin: 30, source: 'manual' as const, tz: 'UTC' };
    const early = '1999-12-31T10:00:00.000Z';
    await expect(addSession(db, { ...input, startedAtUtc: early })).rejects.toMatchObject(
      {
        code: 'VALIDATION',
      },
    );
    const saved = await addSession(db, {
      ...input,
      startedAtUtc: '2000-01-01T10:00:00.000Z',
    });
    await expect(
      updateSession(db, saved.id, { startedAtUtc: early }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('Property 9: accepts exactly the sessions that last and have ended (3.2)', async () => {
    const minutesAgo = fc.integer({ min: -3000, max: 3000 });
    const duration = fc.oneof(
      fc.integer({ min: -600, max: 3000 }),
      fc.constantFrom(0, Number.NaN, Number.POSITIVE_INFINITY),
    );
    await fc.assert(
      fc.asyncProperty(minutesAgo, duration, async (ago, durationMin) => {
        await db.sessions.clear();
        const input = {
          startedAtUtc: new Date(Date.now() - ago * 60_000).toISOString(),
          durationMin,
          source: 'manual' as const,
        };
        if (durationMin > 0 && durationMin <= ago) {
          const saved = await addSession(db, input);
          expect(await db.sessions.toArray()).toEqual([saved]);
          expect(saved).toMatchObject(input);
        } else {
          const rejected = await addSession(db, input).catch((error: unknown) => error);
          expect(rejected).toBeInstanceOf(RepositoryError);
          expect(rejected).toMatchObject({ code: 'VALIDATION' });
          expect((rejected as RepositoryError).message).toMatch(
            durationMin > 0 && Number.isFinite(durationMin)
              ? /cannot end in the future/
              : /longer than zero minutes/,
          );
          expect(await db.sessions.count()).toBe(0);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('stores, edits and clears the note', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      note: '  chapter 3  ',
      source: 'manual',
    });
    expect((await db.sessions.get(session.id))?.note).toBe('chapter 3');
    await updateSession(db, session.id, { durationMin: 30 });
    expect((await db.sessions.get(session.id))?.note).toBe('chapter 3');
    await updateSession(db, session.id, { note: 'chapter 4' });
    expect((await db.sessions.get(session.id))?.note).toBe('chapter 4');
    await updateSession(db, session.id, { note: ' ' });
    expect((await db.sessions.get(session.id))?.note).toBeNull();
  });

  it('rejects a topic of another subject or without its subject (3.1)', async () => {
    const maths = await addSubject(db, { name: 'Maths' });
    const physics = await addSubject(db, { name: 'Physics' });
    const algebra = await addTopic(db, { subjectId: maths.id, name: 'Algebra' });
    for (const subjectId of [physics.id, null]) {
      await expect(
        addSession(db, {
          startedAtUtc: '2024-06-01T08:00:00Z',
          durationMin: 60,
          subjectId,
          topicId: algebra.id,
          source: 'manual',
        }),
      ).rejects.toThrow(/does not belong/);
    }
  });

  it('keeps the detached snapshot on unrelated edits, drops it for a new subject (4.10)', async () => {
    const maths = await addSubject(db, { name: 'Maths' });
    const algebra = await addTopic(db, { subjectId: maths.id, name: 'Algebra' });
    const physics = await addSubject(db, { name: 'Physics' });
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 60,
      subjectId: maths.id,
      topicId: algebra.id,
      source: 'manual',
    });
    await deleteSubjectWithSnapshots(db, maths.id);

    const edited = await updateSession(db, session.id, { note: 'x', subjectId: null });
    expect(edited).toMatchObject({
      subjectNameSnapshot: 'Maths',
      topicNameSnapshot: 'Algebra',
    });

    const relinked = await updateSession(db, session.id, { subjectId: physics.id });
    expect(relinked).toMatchObject({
      subjectId: physics.id,
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
    });

    // Unlinking a subject that still exists is not a deletion: no snapshot.
    const unlinked = await updateSession(db, session.id, { subjectId: null });
    expect(unlinked).toMatchObject({ subjectId: null, subjectNameSnapshot: null });
  });
});

// ─── Overlap detection ───────────────────────────────────────────────────────

describe('Session overlap detection (3.8)', () => {
  it('rejects a manual session that overlaps an existing session', async () => {
    const first = await addSession(db, {
      startedAtUtc: '2024-06-01T10:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    const attempt = addSession(db, {
      startedAtUtc: '2024-06-01T10:30:00Z',
      durationMin: 60,
      source: 'manual',
    });

    const err = await attempt.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SessionOverlapError);
    expect((err as SessionOverlapError).conflictingSessionId).toBe(first.id);
  });

  it('names the conflicting session by date, time and subject, not by id', async () => {
    const biology = await addSubject(db, { name: 'Biology' });
    const first = await addSession(db, {
      startedAtUtc: '2024-06-01T10:00:20Z', // seconds, as a timer session has
      durationMin: 30,
      subjectId: biology.id,
      tz: 'UTC',
      source: 'timer',
    });
    const error = (await addSession(db, {
      startedAtUtc: '2024-06-01T10:15:00Z',
      durationMin: 60,
      source: 'manual',
    }).catch((e: unknown) => e)) as SessionOverlapError;
    expect(error.message).toMatch(/2024/);
    expect(error.message).toMatch(/10:00/);
    // Rounded up, so a session starting at the printed end time is accepted.
    expect(error.message).toMatch(/10:31/);
    expect(error.message).toContain('Biology');
    expect(error.message).not.toContain(first.id);
    await expect(
      addSession(db, {
        startedAtUtc: '2024-06-01T10:31:00Z',
        durationMin: 10,
        source: 'manual',
      }),
    ).resolves.toBeTruthy();
  });

  it('allows adjacent (non-overlapping) sessions', async () => {
    await addSession(db, {
      startedAtUtc: '2024-06-01T09:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    // Starts exactly at the end of the first
    const second = await addSession(db, {
      startedAtUtc: '2024-06-01T10:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    expect(second.id).toBeTruthy();
    expect(await db.sessions.count()).toBe(2);
  });

  it('findConflicts excludes the session being edited', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T10:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    // Should have zero conflicts when excluding itself
    const conflicts = await findConflicts(db, '2024-06-01T10:00:00Z', 60, session.id);
    expect(conflicts).toHaveLength(0);
  });

  it('findConflicts detects overlaps from other sessions', async () => {
    const existing = await addSession(db, {
      startedAtUtc: '2024-06-01T10:00:00Z',
      durationMin: 60,
      source: 'manual',
    });

    const conflicts = await findConflicts(db, '2024-06-01T10:30:00Z', 60);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]!.id).toBe(existing.id);
  });
});

// ─── Subject CRUD and duplicate-name rejection ───────────────────────────────

describe('Subject CRUD (4.1, 4.2)', () => {
  it('creates a subject and rejects duplicates', async () => {
    const subject = await addSubject(db, { name: 'Mathematics' });
    expect(subject.name).toBe('Mathematics');

    await expect(addSubject(db, { name: 'Mathematics' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
  });

  it('treats names differing only in case as duplicates, but allows recasing (4.2)', async () => {
    const maths = await addSubject(db, { name: 'maths' });
    await expect(addSubject(db, { name: 'MATHS' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
    expect((await updateSubject(db, maths.id, { name: 'Maths' })).name).toBe('Maths');
    await addTopic(db, { subjectId: maths.id, name: 'Algebra' });
    await expect(
      addTopic(db, { subjectId: maths.id, name: 'algebra' }),
    ).rejects.toBeInstanceOf(DuplicateNameError);
  });

  it('rejects empty subject names', async () => {
    await expect(addSubject(db, { name: '' })).rejects.toBeInstanceOf(RepositoryError);
    await expect(addSubject(db, { name: '   ' })).rejects.toBeInstanceOf(RepositoryError);
  });

  it('updates a subject name and rejects renaming to an existing name', async () => {
    const s1 = await addSubject(db, { name: 'Physics' });
    await addSubject(db, { name: 'Chemistry' });

    const updated = await updateSubject(db, s1.id, { name: 'Physics II' });
    expect(updated.name).toBe('Physics II');

    await expect(updateSubject(db, s1.id, { name: 'Chemistry' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
  });
});

// ─── Topic CRUD and duplicate-name rejection ─────────────────────────────────

describe('Topic CRUD (4.4)', () => {
  it('creates topics unique per subject', async () => {
    const subject = await addSubject(db, { name: 'Biology' });
    const other = await addSubject(db, { name: 'Physics' });

    const topic = await addTopic(db, { subjectId: subject.id, name: 'Genetics' });
    expect(topic.name).toBe('Genetics');

    // Duplicate within same subject → rejected
    await expect(
      addTopic(db, { subjectId: subject.id, name: 'Genetics' }),
    ).rejects.toBeInstanceOf(DuplicateNameError);

    // Same name in a different subject → allowed
    const dup = await addTopic(db, { subjectId: other.id, name: 'Genetics' });
    expect(dup.name).toBe('Genetics');
  });

  it('rejects empty topic names', async () => {
    const subject = await addSubject(db, { name: 'History' });
    await expect(
      addTopic(db, { subjectId: subject.id, name: '' }),
    ).rejects.toBeInstanceOf(RepositoryError);
  });

  it('updates topic name and note', async () => {
    const subject = await addSubject(db, { name: 'Music' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Theory' });

    const updated = await updateTopic(db, topic.id, {
      name: 'Music Theory',
      note: 'Focus on harmony',
    });
    expect(updated.name).toBe('Music Theory');
    expect(updated.note).toBe('Focus on harmony');
  });
});

// ─── deleteSubjectWithSnapshots ───────────────────────────────────────────────

describe('deleteSubjectWithSnapshots (4.3, 4.10)', () => {
  it('preserves sessions with snapshot names and nulls FKs', async () => {
    const subject = await addSubject(db, { name: 'Computer Science' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Algorithms' });

    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T09:00:00Z',
      durationMin: 90,
      subjectId: subject.id,
      topicId: topic.id,
      source: 'manual',
    });

    const result = await deleteSubjectWithSnapshots(db, subject.id);
    expect(result.sessions).toBe(1);
    expect(result.topics).toBe(1);

    // Subject and topic removed
    expect(await db.subjects.get(subject.id)).toBeUndefined();
    expect(await db.topics.get(topic.id)).toBeUndefined();

    // Session preserved with snapshots and nulled references
    const detached = await db.sessions.get(session.id);
    expect(detached).not.toBeUndefined();
    expect(detached!.subjectId).toBeNull();
    expect(detached!.topicId).toBeNull();
    expect(detached!.subjectNameSnapshot).toBe('Computer Science');
    expect(detached!.topicNameSnapshot).toBe('Algorithms');
    expect(detached!.durationMin).toBe(90);
  });

  it('leaves unrelated sessions untouched (4.10)', async () => {
    const s1 = await addSubject(db, { name: 'Art' });
    const s2 = await addSubject(db, { name: 'Science' });

    const session1 = await addSession(db, {
      startedAtUtc: '2024-06-01T09:00:00Z',
      durationMin: 60,
      subjectId: s1.id,
      source: 'manual',
    });
    const session2 = await addSession(db, {
      startedAtUtc: '2024-06-01T11:00:00Z',
      durationMin: 60,
      subjectId: s2.id,
      source: 'manual',
    });

    await deleteSubjectWithSnapshots(db, s1.id);

    // s1's session is detached
    const d1 = await db.sessions.get(session1.id);
    expect(d1!.subjectId).toBeNull();
    expect(d1!.subjectNameSnapshot).toBe('Art');

    // s2's session is untouched
    const d2 = await db.sessions.get(session2.id);
    expect(d2!.subjectId).toBe(s2.id);
    expect(d2!.subjectNameSnapshot).toBeNull();
  });

  it('detached sessions still support daily totals calculations (4.10)', async () => {
    const subject = await addSubject(db, { name: 'Economics' });

    await addSession(db, {
      startedAtUtc: '2024-06-01T08:00:00Z',
      durationMin: 120,
      subjectId: subject.id,
      source: 'manual',
    });

    await deleteSubjectWithSnapshots(db, subject.id);

    // Session should still exist and be retrievable
    const all = await sessionsByRange(db, { fromDay: '2024-06-01', toDay: '2024-06-01' });
    expect(all.length).toBe(1);
    expect(all[0]!.durationMin).toBe(120);
    expect(all[0]!.subjectId).toBeNull();
    expect(all[0]!.subjectNameSnapshot).toBe('Economics');
  });
});

// ─── deleteTopicWithSnapshots ─────────────────────────────────────────────────

describe('deleteTopicWithSnapshots (4.9)', () => {
  it('preserves sessions with topic snapshot, subject and siblings intact', async () => {
    const subject = await addSubject(db, { name: 'Literature' });
    const topic1 = await addTopic(db, { subjectId: subject.id, name: 'Poetry' });
    const topic2 = await addTopic(db, { subjectId: subject.id, name: 'Prose' });

    const session = await addSession(db, {
      startedAtUtc: '2024-06-01T09:00:00Z',
      durationMin: 45,
      subjectId: subject.id,
      topicId: topic1.id,
      source: 'manual',
    });

    const count = await deleteTopicWithSnapshots(db, topic1.id);
    expect(count).toBe(1);

    // topic1 is gone; topic2 and subject survive
    expect(await db.topics.get(topic1.id)).toBeUndefined();
    expect(await db.topics.get(topic2.id)).not.toBeUndefined();
    expect(await db.subjects.get(subject.id)).not.toBeUndefined();

    // Session preserved with topic snapshot
    const detached = await db.sessions.get(session.id);
    expect(detached!.topicId).toBeNull();
    expect(detached!.topicNameSnapshot).toBe('Poetry');
    // Subject reference preserved since we only deleted the topic
    expect(detached!.subjectId).toBe(subject.id);
  });

  it('FK null and snapshot render correctly in session list (4.10)', async () => {
    const subject = await addSubject(db, { name: 'Psychology' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Cognition' });

    await addSession(db, {
      startedAtUtc: '2024-06-01T14:00:00Z',
      durationMin: 30,
      subjectId: subject.id,
      topicId: topic.id,
      source: 'manual',
    });

    await deleteTopicWithSnapshots(db, topic.id);

    const sessions = await sessionsByRange(db, {
      fromDay: '2024-06-01',
      toDay: '2024-06-01',
    });

    expect(sessions.length).toBe(1);
    const s = sessions[0]!;
    expect(s.topicId).toBeNull();
    expect(s.topicNameSnapshot).toBe('Cognition');
    expect(s.subjectId).toBe(subject.id); // subject still alive
  });
});
