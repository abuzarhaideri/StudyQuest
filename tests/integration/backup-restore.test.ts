import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseBackup } from '../../apps/web/src/features/settings/storage/parseBackup';
import { restoreBackup } from '../../apps/web/src/features/settings/storage/restoreBackup';
import { resolveSessionTimes } from '../../apps/web/src/features/study/sessionTimes';
import {
  EMPTY_CHECKPOINTS,
  StudyQuestDatabase,
  addSession,
  addSubject,
  addTopic,
  listSubjects,
  markSynced,
  openDatabase,
  pendingSummaries,
  refreshSyncQueue,
  updatePreferences,
  type Exam,
  type StudySession,
  type Subject,
  type SyncQueueRecord,
  type Topic,
} from '../../apps/web/src/lib/db';
import { salvageRecords } from '../../apps/web/src/lib/db/storageMonitor';
import { makeSession } from '../unit/helpers/history';

/** Restoring a full backup: which files are accepted, and what is merged how. */

const NOW = Date.parse('2026-06-01T12:00:00.000Z');
const CREATED = '2026-01-01T00:00:00.000Z';
const DAY = '2026-01-05';

const biology: Subject = {
  id: 's1',
  name: 'Biology',
  color: '#112233',
  createdAt: CREATED,
};
const cells: Topic = {
  id: 't1',
  subjectId: 's1',
  name: 'Cells',
  note: 'membranes',
  checkpoints: { ...EMPTY_CHECKPOINTS, earlyBird: true },
  createdAt: CREATED,
};
const session: StudySession = makeSession({
  id: 'x1',
  startedAtUtc: `${DAY}T09:00:00.000Z`,
  subjectId: 's1',
  topicId: 't1',
  note: 'chapter 1',
});
const exam: Exam = {
  id: 'e1',
  title: 'Finals',
  subjectId: 's1',
  subjectNameSnapshot: null,
  examDateLocal: '2026-02-01',
  note: null,
  createdAt: CREATED,
};
const sent: SyncQueueRecord = {
  id: DAY,
  dayLocal: DAY,
  tz: 'UTC',
  minutes: 60,
  status: 'synced',
  syncedAt: `${DAY}T10:30:00.000Z`,
  syncedAccountId: 'me',
  attempts: 1,
};
const FULL = {
  subjects: [biology],
  topics: [cells],
  sessions: [session],
  exams: [exam],
  syncQueue: [sent],
};

function file(
  tables: Record<string, unknown>,
  rest: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    app: 'StudyQuest',
    version: 1,
    savedAt: CREATED,
    tables,
    ...rest,
  });
}

const parse = (tables: Record<string, unknown>) => parseBackup(file(tables), NOW);

describe('reading a backup file', () => {
  it.each([
    ['no JSON', 'date,minutes\n2026-01-05,60'],
    ['another JSON file', '{"tables":{"sessions":[]}}'],
    ['another app', file({}).replace('StudyQuest', 'Other')],
    ['no tables', '{"app":"StudyQuest"}'],
    ['a table that is no list', file({ sessions: { length: 1 } })],
    ['nothing', ''],
    ['null', 'null'],
  ])('rejects %s', (_, text) => {
    expect(() => parseBackup(text, NOW)).toThrow(/not a StudyQuest backup/);
  });

  it('rejects a newer format and accepts files without a version', () => {
    expect(() => parseBackup(file(FULL, { version: 2 }), NOW)).toThrow(/newer version/);
    const { version: _, ...old } = JSON.parse(file(FULL)) as Record<string, unknown>;
    expect(parseBackup(JSON.stringify(old), NOW).sessions).toEqual([session]);
  });

  it('keeps complete records unchanged', () => {
    expect(parse(FULL)).toMatchObject({ ...FULL, damaged: 0 });
  });

  it.each<[string, Record<string, unknown>]>([
    ['zero duration', { durationMin: 0 }],
    ['text as duration', { durationMin: '60' }],
    ['no duration', { durationMin: null }],
    ['a length no session can have', { durationMin: 2881 }],
    ['an unreadable start', { startedAtUtc: 'yesterday' }],
    ['a start without a timezone', { startedAtUtc: '2026-01-05T09:00:00' }],
    ['an unknown timezone', { tz: 'Mars/Olympus' }],
    ['a day that does not exist', { dayLocal: '2026-02-30' }],
    ['a day that does not fit the start', { dayLocal: '2026-01-08' }],
    [
      'an end in the future',
      { startedAtUtc: '2026-06-03T09:00:00.000Z', dayLocal: '2026-06-03' },
    ],
    [
      'a day before 2000',
      { startedAtUtc: '1999-12-30T09:00:00.000Z', dayLocal: '1999-12-30' },
    ],
    ['an unknown source', { source: 'import' }],
    ['an empty id', { id: '' }],
    ['a note that is no text', { note: { html: '<b>' } }],
  ])('leaves out a session with %s, and only that one', (_, change) => {
    const backup = parse({ ...FULL, sessions: [{ ...session, ...change }, session] });
    expect(backup.sessions).toEqual([session]);
    expect(backup.damaged).toBe(1);
  });

  it('keeps the longest session the form allows, across the end of summer time', () => {
    const { times } = resolveSessionTimes(
      '2025-10-25',
      '12:00',
      '11:59',
      'Europe/Berlin',
    ) as { times: { startMs: number; durationMin: number } };
    expect(times.durationMin).toBe(25 * 60 - 1);
    const longest = {
      ...session,
      startedAtUtc: new Date(times.startMs).toISOString(),
      durationMin: times.durationMin,
      tz: 'Europe/Berlin',
      dayLocal: '2025-10-25',
    };
    expect(parse({ sessions: [longest] })).toMatchObject({
      sessions: [longest],
      damaged: 0,
    });
  });

  it('leaves out damaged subjects, topics and exams', () => {
    const backup = parse({
      subjects: [biology, { ...biology, name: '  ' }, null, 'Biology'],
      topics: [cells, { ...cells, checkpoints: { earlyBird: 'yes' } }],
      exams: [exam, { ...exam, examDateLocal: 'soon' }],
    });
    expect(backup).toMatchObject({ subjects: [biology], topics: [cells], exams: [exam] });
    expect(backup.damaged).toBe(5);
  });

  it('drops unknown fields and unusable colours, and fills in missing notes', () => {
    const { note: _, ...withoutNote } = session;
    const backup = parse({
      subjects: [{ ...biology, color: 'url(https://evil.example)', admin: true }],
      sessions: [withoutNote],
    });
    expect(backup.subjects).toEqual([{ ...biology, color: null }]);
    expect(backup.sessions).toEqual([{ ...session, note: null }]);
  });

  it('stores times in one form, because they are compared as text', () => {
    const backup = parse({
      sessions: [{ ...session, startedAtUtc: `${DAY}T09:00:00Z` }],
    });
    expect(backup.sessions[0]!.startedAtUtc).toBe(`${DAY}T09:00:00.000Z`);
  });
});

describe('restoring', () => {
  let db: StudyQuestDatabase;
  let counter = 0;

  beforeEach(async () => {
    db = new StudyQuestDatabase(`restore-${++counter}`, { indexedDB, IDBKeyRange });
    await openDatabase(db);
  });
  afterEach(() => db.delete());

  const restore = (tables: Record<string, unknown>) => restoreBackup(db, parse(tables));

  it('brings everything back on an empty device', async () => {
    const prefs = {
      id: 'prefs',
      theme: 'dark',
      defaultTimerMin: 60,
      timezoneOverride: null,
    };
    const timer = { id: 'active', presetMin: 30 };
    const result = await restore({ ...FULL, preferences: [prefs], timerState: [timer] });

    expect(result).toEqual({
      subjects: 1,
      topics: 1,
      sessions: 1,
      exams: 1,
      alreadyHere: 0,
      leftOut: 0,
    });
    const { tables } = await salvageRecords(db);
    expect(tables).toEqual({ ...FULL, preferences: [prefs], timerState: [] });
  });

  it('adds nothing the second time', async () => {
    await restore(FULL);
    const before = await salvageRecords(db);
    expect(await restore(FULL)).toMatchObject({
      subjects: 0,
      topics: 0,
      sessions: 0,
      exams: 0,
      alreadyHere: 4,
    });
    expect(await salvageRecords(db)).toEqual(before);
  });

  it('never changes what is already here', async () => {
    await restore(FULL);
    await db.subjects.update('s1', { name: 'Life science' });
    await db.sessions.update('x1', { durationMin: 90 });
    await db.exams.update('e1', { title: 'Moved' });
    await updatePreferences(db, { theme: 'light' });
    const before = await salvageRecords(db);

    const prefs = {
      id: 'prefs',
      theme: 'dark',
      defaultTimerMin: 60,
      timezoneOverride: null,
    };
    await restore({ ...FULL, preferences: [prefs] });
    expect((await salvageRecords(db)).tables).toEqual(before.tables);
  });

  it('attaches records to a subject and topic with the same name', async () => {
    const here = await addSubject(db, { name: 'BIOLOGY' });
    const topic = await addTopic(db, { subjectId: here.id, name: 'cells' });
    const nerves = { ...cells, id: 't2', name: 'Nerves' };
    const result = await restore({
      ...FULL,
      topics: [cells, nerves],
      sessions: [session, { ...session, id: 'x2', topicId: 't2' }],
    });

    expect(result).toMatchObject({ subjects: 0, topics: 1, sessions: 2, alreadyHere: 2 });
    expect(await listSubjects(db)).toEqual([here]);
    expect(await db.sessions.get('x1')).toMatchObject({
      subjectId: here.id,
      topicId: topic.id,
    });
    expect(await db.sessions.get('x2')).toMatchObject({
      subjectId: here.id,
      topicId: 't2',
    });
    expect(await db.topics.get('t2')).toMatchObject({ subjectId: here.id });
    expect(await db.exams.get('e1')).toMatchObject({ subjectId: here.id });
  });

  it('copes with a file that repeats ids and names', async () => {
    const result = await restore({
      ...FULL,
      subjects: [biology, biology, { ...biology, id: 's9', name: 'biology' }],
      topics: [cells, { ...cells, id: 't9', subjectId: 's9' }],
      sessions: [
        session,
        session,
        { ...session, id: 'x9', subjectId: 's9', topicId: 't9' },
      ],
      exams: [exam, exam],
    });
    expect(result).toMatchObject({ subjects: 1, topics: 1, sessions: 2, exams: 1 });
    expect(await db.sessions.get('x9')).toMatchObject({ subjectId: 's1', topicId: 't1' });
  });

  it('keeps sessions and exams whose subject the backup has lost', async () => {
    const named = {
      ...session,
      id: 'x2',
      subjectId: null,
      topicId: null,
      subjectNameSnapshot: 'Art',
    };
    const result = await restore({ ...FULL, subjects: [], sessions: [session, named] });
    expect(result).toMatchObject({ topics: 0, sessions: 2, exams: 1, leftOut: 1 });
    expect(await db.sessions.get('x1')).toMatchObject({ subjectId: null, topicId: null });
    expect(await db.sessions.get('x2')).toMatchObject({ subjectNameSnapshot: 'Art' });
    expect(await db.exams.get('e1')).toMatchObject({ subjectId: null });
  });

  it('adds nothing at all when storing fails', async () => {
    db.exams.hook('creating', () => {
      throw new Error('disk problem');
    });
    await expect(restore(FULL)).rejects.toThrow();
    expect((await salvageRecords(db)).recordCount).toBe(0);
  });

  describe('and the online score', () => {
    async function toSend() {
      await refreshSyncQueue(db);
      return pendingSummaries(db, 'me');
    }

    it('does not send days again that were sent before', async () => {
      await restore(FULL);
      expect(await toSend()).toEqual([]);
    });

    it('never sends 0 minutes for a day whose sessions the backup has lost', async () => {
      await restore({ ...FULL, sessions: [] });
      expect(await toSend()).toEqual([]);
      expect(await db.syncQueue.count()).toBe(0);
    });

    it('sends a day whose total differs from what was sent', async () => {
      await restore({ ...FULL, syncQueue: [{ ...sent, minutes: 30 }] });
      expect(await toSend()).toEqual([{ day: DAY, tz: 'UTC', minutes: 60 }]);
    });

    it('sends the combined total of a day studied on both devices', async () => {
      await addSession(db, {
        startedAtUtc: `${DAY}T15:00:00.000Z`,
        durationMin: 30,
        tz: 'UTC',
        source: 'manual',
      });
      await refreshSyncQueue(db);
      await markSynced(db, 'me', { day: DAY, tz: 'UTC', minutes: 30 });
      expect(await toSend()).toEqual([]);

      await restore(FULL);
      expect(await toSend()).toEqual([{ day: DAY, tz: 'UTC', minutes: 90 }]);
    });

    it('sends everything to an account that has not received it', async () => {
      await restore(FULL);
      await refreshSyncQueue(db);
      expect(await pendingSummaries(db, 'other')).toHaveLength(1);
    });
  });

  it('restores a long history quickly', async () => {
    const start = Date.parse('2010-01-01T06:00:00.000Z');
    const sessions = Array.from({ length: 12_000 }, (_, i) =>
      makeSession({
        id: `x${i}`,
        startedAtUtc: new Date(start + i * 8 * 3_600_000).toISOString(),
        subjectId: 's1',
      }),
    );
    const result = await restore({ ...FULL, sessions });
    expect(result.sessions).toBe(12_000);
  });
});
