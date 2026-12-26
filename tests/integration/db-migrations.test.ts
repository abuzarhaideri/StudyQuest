/**
 * Dexie migration-path tests (Requirement 16.2; task 2.2).
 *
 * Covers: fresh (v0, absent) database open creating every version-1
 * store with the design §3.1 indexes; data survival across close and
 * reopen; and the version-upgrade machinery (old layout -> new
 * schema) including seed/upgrade helpers.
 *
 * Validates: Requirements 16.2, 3.1, 4.1, 4.4, 14.1.
 */

import { Dexie, type DexieOptions } from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import { SCHEMA_V1 } from '../../apps/web/src/lib/db/schema';
import { localDayOf } from '../../apps/web/src/lib/db/dayKey';
import { addSession } from '../../apps/web/src/lib/db/sessions';
import { addSubject } from '../../apps/web/src/lib/db/subjects';
import { seedDatabase } from '../../apps/web/src/lib/db/seed';
import { createTestDb, fakeOptions, reopenDb } from './helpers/testDb';

let db: StudyQuestDatabase;

beforeEach(() => {
  db = createTestDb();
});

afterEach(async () => {
  await db.delete();
});

describe('fresh (v0) database opens at schema version 1', () => {
  it('creates all seven private stores', async () => {
    await db.open();
    expect(db.verno).toBe(1);
    const names = db.tables.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        'exams',
        'preferences',
        'sessions',
        'subjects',
        'syncQueue',
        'timerState',
        'topics',
      ].sort(),
    );
  });

  it('indexes match design §3.1 (compound and unique indexes are live)', async () => {
    await db.open();
    // Unique subject name.
    await db.subjects.add({
      id: 's1',
      name: 'Mathematics',
      color: null,
      createdAt: new Date().toISOString(),
    });
    await expect(
      db.subjects.add({
        id: 's2',
        name: 'Mathematics',
        color: null,
        createdAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();

    // Compound unique [subjectId+name] for topics.
    await db.topics.add({
      id: 't1',
      subjectId: 's1',
      name: 'Calculus',
      note: null,
      checkpoints: {
        earlyBird: false,
        intermediate: false,
        revisionDone: false,
        pro: false,
      },
      createdAt: new Date().toISOString(),
    });
    await expect(
      db.topics.add({
        id: 't2',
        subjectId: 's1',
        name: 'Calculus',
        note: null,
        checkpoints: {
          earlyBird: false,
          intermediate: false,
          revisionDone: false,
          pro: false,
        },
        createdAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();
    // Same topic name in a different subject is allowed.
    await expect(
      db.topics.add({
        id: 't3',
        subjectId: 'other-subject',
        name: 'Calculus',
        note: null,
        checkpoints: {
          earlyBird: false,
          intermediate: false,
          revisionDone: false,
          pro: false,
        },
        createdAt: new Date().toISOString(),
      }),
    ).resolves.toBe('t3');

    // Compound [dayLocal+subjectId] session index is queryable.
    await db.sessions.add({
      id: 'x1',
      startedAtUtc: '2024-03-01T09:00:00Z',
      durationMin: 30,
      subjectId: 's1',
      topicId: null,
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
      tz: 'UTC',
      dayLocal: '2024-03-01',
      source: 'manual',
      createdAt: new Date().toISOString(),
    });
    const rows = await db.sessions
      .where('[dayLocal+subjectId]')
      .equals(['2024-03-01', 's1'])
      .toArray();
    expect(rows).toHaveLength(1);
  });
});

describe('reopen preserves version-1 data without re-upgrade', () => {
  it('keeps seeded records across close and reopen', async () => {
    const name = db.name;
    const seeded = await seedDatabase(db, {
      subjects: [{ name: 'Biology', topics: [{ name: 'Genetics' }] }],
      sessions: [
        {
          startedAtUtc: '2024-05-10T08:00:00Z',
          durationMin: 45,
          subjectIndex: 0,
          topicIndex: 0,
        },
      ],
    });
    await db.close();

    const reopened = reopenDb(name);
    const subjects = await reopened.subjects.toArray();
    const topics = await reopened.topics.toArray();
    const sessions = await reopened.sessions.toArray();
    expect(subjects.map((s) => s.name)).toEqual(['Biology']);
    expect(topics.map((t) => t.name)).toEqual(['Genetics']);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].dayLocal).toBe('2024-05-10');
    expect(sessions[0].tz).toBe(seeded.sessions[0].tz);
    expect(sessions[0].id).toBe(seeded.sessions[0].id);
    await reopened.close();
  });
});

/**
 * Upgrade drill: an older minimal layout (pre-v1 "legacy") is upgraded
 * to the full v1 schema, deriving missing immutable fields
 * (`tz`/`dayLocal`) inside the upgrade transaction.
 */
describe('legacy layout upgrade to schema version 1', () => {
  it('migrates legacy sessions and preserves subject data', async () => {
    const name = `StudyQuest-legacy-${Date.now()}`;
    const options: DexieOptions = fakeOptions;

    interface LegacySubject {
      id: string;
      name: string;
      createdAt: string;
    }
    interface LegacySession {
      id: string;
      startedAtUtc: string;
      durationMin: number;
      subjectId: string | null;
    }

    // "v0": an older, smaller store layout.
    const legacy = new Dexie(name, options);
    legacy.version(1).stores({
      subjects: 'id, name',
      sessions: 'id, startedAtUtc',
    });
    await legacy.open();
    const legacySubjects = legacy.table<LegacySubject, string>('subjects');
    const legacySessions = legacy.table<LegacySession, string>('sessions');
    await legacySubjects.add({
      id: 'legacy-s1',
      name: 'Chemistry',
      createdAt: '2023-01-01T00:00:00Z',
    });
    await legacySessions.add({
      id: 'legacy-x1',
      startedAtUtc: '2024-06-01T22:15:00Z',
      durationMin: 90,
      subjectId: 'legacy-s1',
    });
    await legacy.close();

    // v1 upgrade: full schema, deriving immutable day keys.
    const upgraded = new Dexie(name, options);
    upgraded.version(1).stores({
      subjects: 'id, name',
      sessions: 'id, startedAtUtc',
    });
    upgraded
      .version(2)
      .stores(SCHEMA_V1)
      .upgrade(async (tx) => {
        await tx
          .table('sessions')
          .toCollection()
          .modify((session: Record<string, unknown>) => {
            if (!session.tz) session.tz = 'UTC';
            if (!session.dayLocal) {
              session.dayLocal = localDayOf(session.startedAtUtc as string, 'UTC');
            }
            if (!session.topicId) session.topicId = null;
            if (!session.subjectNameSnapshot) session.subjectNameSnapshot = null;
            if (!session.topicNameSnapshot) session.topicNameSnapshot = null;
            if (!session.source) session.source = 'manual';
            if (!session.createdAt) session.createdAt = new Date(0).toISOString();
          });
      });
    await upgraded.open();
    expect(upgraded.verno).toBe(2);

    const subjects2 = upgraded.table<LegacySubject, string>('subjects');
    const subject = await subjects2.get('legacy-s1');
    expect(subject?.name).toBe('Chemistry');

    const sessions2 = upgraded.table<
      LegacySession & {
        topicId: string | null;
        subjectNameSnapshot: string | null;
        topicNameSnapshot: string | null;
        tz: string;
        dayLocal: string;
        source: string;
        createdAt: string;
      },
      string
    >('sessions');
    const session = await sessions2.get('legacy-x1');
    expect(session).toMatchObject({
      subjectId: 'legacy-s1',
      tz: 'UTC',
      dayLocal: '2024-06-01',
      durationMin: 90,
    });

    // The upgraded database accepts fresh writes through the
    // repository layer (seed helper).
    const fresh = await addSubject(upgraded as unknown as StudyQuestDatabase, {
      name: 'Added After Upgrade',
    });
    expect(fresh.name).toBe('Added After Upgrade');
    await addSession(upgraded as unknown as StudyQuestDatabase, {
      startedAtUtc: '2024-06-02T10:00:00Z',
      durationMin: 30,
      subjectId: fresh.id,
      source: 'manual',
    });
    const added = await (upgraded as unknown as StudyQuestDatabase).sessions.toArray();
    expect(added).toHaveLength(2);
    await upgraded.delete();
  });
});

describe('production schema constant', () => {
  it('declares exactly the seven stores from design §3.1', () => {
    expect(Object.keys(SCHEMA_V1).sort()).toEqual(
      [
        'exams',
        'preferences',
        'sessions',
        'subjects',
        'syncQueue',
        'timerState',
        'topics',
      ].sort(),
    );
  });
});
