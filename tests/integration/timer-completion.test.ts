/**
 * Focus-timer runs against a real (fake-indexeddb) database: exactly-once
 * completion, overlap choice, start timezone, deleted links and actions from
 * several tabs, each tab being its own database handle.
 *
 * Validates: Requirements 3.3, 3.6, 3.9, 4.10, 5.1-5.8, 15.6; Property 7.
 */

import { Dexie } from 'dexie';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMER_PRESETS } from '@studyquest/shared';
import {
  applyTimerAction,
  isTimerExpired,
  remainingMs,
  toTimerState,
} from '../../apps/web/src/features/focus/timerReducer';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import { addSession } from '../../apps/web/src/lib/db/sessions';
import {
  addSubject,
  deleteSubjectWithSnapshots,
} from '../../apps/web/src/lib/db/subjects';
import { addTopic, deleteTopicWithSnapshots } from '../../apps/web/src/lib/db/topics';
import {
  completeTimerRun,
  discardTimerRun,
  dismissTimerRun,
  getTimerState,
  watchTimerState,
  type TimerRun,
} from '../../apps/web/src/lib/db/timerState';
import { createTestDb, reopenDb } from './helpers/testDb';

const MIN = 60_000;
const START = Date.parse('2024-06-01T10:00:00.000Z');
const RUN_ID = '2024-06-01T10:00:00.000Z';

let db: StudyQuestDatabase;
let otherTab: StudyQuestDatabase;

beforeEach(() => {
  db = createTestDb();
  otherTab = reopenDb(db.name);
});

afterEach(async () => {
  vi.restoreAllMocks();
  otherTab.close();
  await db.delete();
});

function start(
  preset: 30 | 45 | 60 | 90 = 30,
  links: Parameters<typeof applyTimerAction>[2] = {},
  nowMs = START,
) {
  return applyTimerAction(db, { type: 'START', preset, nowMs }, links);
}

function complete(
  nowMs: number,
  options: { handle?: StudyQuestDatabase; keepOverlap?: boolean } = {},
) {
  return completeTimerRun(options.handle ?? db, {
    startedAtUtc: RUN_ID,
    nowMs,
    keepOverlap: options.keepOverlap,
  });
}

describe('exactly-once completion (5.5-5.7)', () => {
  it('creates one session of the preset length and records its id on the run', async () => {
    await start(45);
    const result = await complete(START + 45 * MIN);

    const sessions = await db.sessions.toArray();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      startedAtUtc: RUN_ID,
      durationMin: 45,
      source: 'timer',
    });
    expect(result).toEqual({ status: 'saved', sessionId: sessions[0]!.id });
    expect((await getTimerState(db))?.completedSessionId).toBe(sessions[0]!.id);
  });

  it('creates one session for N concurrent completions from two database handles', async () => {
    await start();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        complete(START + 30 * MIN + i, { handle: i % 2 === 0 ? db : otherTab }),
      ),
    );

    const sessions = await db.sessions.toArray();
    expect(sessions).toHaveLength(1);
    for (const result of results) {
      expect(result).toEqual({ status: 'saved', sessionId: sessions[0]!.id });
    }
  });

  it('Property 7: any number of completions, across a reopen, yields one session', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...TIMER_PRESETS),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 0, max: 72 * 60 * MIN }),
        async (preset, calls, lateBy) => {
          const first = createTestDb();
          await applyTimerAction(first, { type: 'START', preset, nowMs: START });
          first.close();
          const second = reopenDb(first.name);
          try {
            const nowMs = START + preset * MIN + lateBy;
            await Promise.all(
              Array.from({ length: calls }, () =>
                completeTimerRun(second, { startedAtUtc: RUN_ID, nowMs }),
              ),
            );
            const sessions = await second.sessions.toArray();
            expect(sessions.map((s) => s.durationMin)).toEqual([preset]);
          } finally {
            await second.delete();
          }
        },
      ),
      { numRuns: 100 },
    );
  }, 30_000);

  it('does nothing before the target end, while paused, or for a replaced run', async () => {
    await start();
    expect(await complete(START + 30 * MIN - 1)).toEqual({ status: 'none' });

    await applyTimerAction(db, { type: 'PAUSE', nowMs: START + 10 * MIN });
    expect(await complete(START + 60 * MIN)).toEqual({ status: 'none' });

    await discardTimerRun(db, RUN_ID);
    await start(30, {}, START + MIN);
    expect(await complete(START + 90 * MIN)).toEqual({ status: 'none' });
    expect(await db.sessions.count()).toBe(0);
  });

  it('leaves neither a session nor a completed run when a write fails (3.6)', async () => {
    await start();
    vi.spyOn(db.timerState, 'put').mockRejectedValueOnce(new Error('disk full'));
    await expect(complete(START + 30 * MIN)).rejects.toThrow('disk full');
    expect(await db.sessions.count()).toBe(0);
    expect((await getTimerState(db))?.completedSessionId).toBeNull();

    // The run is still there, so trying again saves it.
    expect((await complete(START + 31 * MIN)).status).toBe('saved');
    expect(await db.sessions.count()).toBe(1);
  });

  it('dismissing a saved run frees the timer and keeps the session (5.8)', async () => {
    await start();
    await complete(START + 30 * MIN);
    await dismissTimerRun(db, RUN_ID);
    expect(await getTimerState(db)).toBeNull();
    expect(await complete(START + 31 * MIN)).toEqual({ status: 'none' });
    expect(await db.sessions.count()).toBe(1);
  });

  it('a reset discards the run without a session, but not one already saved (5.3)', async () => {
    await start();
    await discardTimerRun(db, RUN_ID);
    expect(await getTimerState(db)).toBeNull();
    expect(await db.sessions.count()).toBe(0);

    await start();
    await complete(START + 30 * MIN);
    await discardTimerRun(otherTab, RUN_ID);
    expect((await getTimerState(db))?.completedSessionId).not.toBeNull();
  });
});

describe('overlap with an existing session (3.9)', () => {
  async function startWithConflict() {
    const maths = await addSubject(db, { name: 'Maths' });
    const manual = await addSession(db, {
      startedAtUtc: '2024-06-01T10:10:00Z',
      durationMin: 15,
      subjectId: maths.id,
      tz: 'UTC',
      source: 'manual',
    });
    await start();
    return manual;
  }

  it('saves nothing until the user chooses, and names the conflicting session', async () => {
    const manual = await startWithConflict();
    const result = await complete(START + 30 * MIN);
    if (result.status !== 'overlap') throw new Error(`unexpected ${result.status}`);
    expect(result.conflicts.map((c) => c.id)).toEqual([manual.id]);
    expect(result.conflicts[0]!.label).toContain('Maths');
    expect(result.conflicts[0]!.label).toContain('10:10');
    expect(result.conflicts[0]!.label).toContain('10:25');
    expect(await db.sessions.count()).toBe(1);

    // The unanswered question is asked again after a reload.
    const reloaded = await complete(START + 500 * MIN, { handle: otherTab });
    expect(reloaded.status).toBe('overlap');
  });

  it('keep saves the overlapping session exactly once', async () => {
    await startWithConflict();
    await Promise.all([
      complete(START + 30 * MIN, { keepOverlap: true }),
      complete(START + 30 * MIN, { keepOverlap: true, handle: otherTab }),
    ]);
    const timers = (await db.sessions.toArray()).filter((s) => s.source === 'timer');
    expect(timers).toHaveLength(1);
  });

  it('discard saves nothing and frees the timer', async () => {
    await startWithConflict();
    await complete(START + 30 * MIN);
    await discardTimerRun(db, RUN_ID);
    expect(await complete(START + 31 * MIN, { keepOverlap: true })).toEqual({
      status: 'none',
    });
    expect((await db.sessions.toArray()).map((s) => s.source)).toEqual(['manual']);
  });
});

describe('links and timezone captured at the start', () => {
  it('stores the timezone active at the start, not at completion (3.3)', async () => {
    const lateEvening = Date.parse('2024-06-01T19:30:00.000Z'); // 00:30 in Karachi
    await start(30, { tz: 'Asia/Karachi' }, lateEvening);
    await completeTimerRun(db, {
      startedAtUtc: new Date(lateEvening).toISOString(),
      nowMs: lateEvening + 30 * MIN,
    });
    const [session] = await db.sessions.toArray();
    expect(session).toMatchObject({ tz: 'Asia/Karachi', dayLocal: '2024-06-02' });
  });

  it('links the chosen subject and topic after a reload (5.5)', async () => {
    const subject = await addSubject(db, { name: 'Maths' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Algebra' });
    await start(30, { subjectId: subject.id, topicId: topic.id });
    await complete(START + 30 * MIN, { handle: otherTab });
    expect((await db.sessions.toArray())[0]).toMatchObject({
      subjectId: subject.id,
      topicId: topic.id,
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
    });
  });

  it('still saves, with the recorded names, when the subject was deleted mid-run', async () => {
    const subject = await addSubject(db, { name: 'Maths' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Algebra' });
    await start(30, { subjectId: subject.id, topicId: topic.id });
    await deleteSubjectWithSnapshots(db, subject.id);
    expect((await complete(START + 30 * MIN)).status).toBe('saved');
    expect((await db.sessions.toArray())[0]).toMatchObject({
      subjectId: null,
      topicId: null,
      subjectNameSnapshot: 'Maths',
      topicNameSnapshot: 'Algebra',
    });
  });

  it('keeps the subject when only the topic was deleted mid-run', async () => {
    const subject = await addSubject(db, { name: 'Maths' });
    const topic = await addTopic(db, { subjectId: subject.id, name: 'Algebra' });
    await start(30, { subjectId: subject.id, topicId: topic.id });
    await deleteTopicWithSnapshots(db, topic.id);
    await complete(START + 30 * MIN);
    expect((await db.sessions.toArray())[0]).toMatchObject({
      subjectId: subject.id,
      topicId: null,
      topicNameSnapshot: 'Algebra',
    });
  });

  it('saves without links when they point at records that no longer exist', async () => {
    await start(30, { subjectId: 'gone', topicId: 'gone-too' });
    expect((await complete(START + 30 * MIN)).status).toBe('saved');
    expect((await db.sessions.toArray())[0]).toMatchObject({
      subjectId: null,
      topicId: null,
    });
  });
});

describe('persisted pause and resume (5.2, 5.4)', () => {
  it('restores remaining time and total paused time across several pauses', async () => {
    await start();
    await applyTimerAction(db, { type: 'PAUSE', nowMs: START + 5 * MIN });
    await applyTimerAction(otherTab, { type: 'RESUME', nowMs: START + 12 * MIN });
    await applyTimerAction(db, { type: 'PAUSE', nowMs: START + 15 * MIN });
    await applyTimerAction(otherTab, { type: 'RESUME', nowMs: START + 18 * MIN });

    const restored = toTimerState(await getTimerState(otherTab));
    expect(restored.status).toBe('running');
    expect(restored.totalPausedMs).toBe(10 * MIN);
    // 18 minutes after the start, 10 of them paused: 8 minutes are done.
    expect(remainingMs(restored, START + 18 * MIN)).toBe(22 * MIN);
    expect(isTimerExpired(restored, START + 40 * MIN - 1)).toBe(false);
    expect(isTimerExpired(restored, START + 40 * MIN)).toBe(true);
  });

  it('pausing after the target end completes instead of extending the run', async () => {
    await start();
    const next = await applyTimerAction(db, { type: 'PAUSE', nowMs: START + 31 * MIN });
    expect(next.status).toBe('completed');
    expect((await getTimerState(db))?.pausedAtUtc).toBeNull();
    expect((await complete(START + 31 * MIN)).status).toBe('saved');
  });

  it('a second start, here or in another tab, keeps the active run', async () => {
    await start(30);
    const second = await applyTimerAction(otherTab, {
      type: 'START',
      preset: 90,
      nowMs: START + 5 * MIN,
    });
    expect(second).toMatchObject({ presetMinutes: 30, startedAt: START });
    expect(await getTimerState(db)).toMatchObject({
      presetMin: 30,
      startedAtUtc: RUN_ID,
    });
  });

  it('a stale resume or pause does not touch a run in the other state', async () => {
    await start();
    await applyTimerAction(otherTab, { type: 'RESUME', nowMs: START + 5 * MIN });
    await applyTimerAction(db, { type: 'PAUSE', nowMs: START + 6 * MIN });
    await applyTimerAction(otherTab, { type: 'PAUSE', nowMs: START + 9 * MIN });
    expect(await getTimerState(db)).toMatchObject({
      pausedAtUtc: new Date(START + 6 * MIN).toISOString(),
      targetEndUtc: new Date(START + 30 * MIN).toISOString(),
    });
  });
});

describe('live view and corrupt records', () => {
  // Dexie's live queries only run when a global IndexedDB exists.
  const { dependencies } = Dexie;
  const original = dependencies.indexedDB;
  beforeEach(() => {
    dependencies.indexedDB = fakeIndexedDB as never;
  });
  afterEach(() => {
    dependencies.indexedDB = original;
  });

  it('reports the current run and later changes', async () => {
    const seen: Array<TimerRun | null> = [];
    const stop = watchTimerState(
      db,
      (run) => seen.push(run),
      (err) => {
        throw err;
      },
    );
    await vi.waitFor(() => expect(seen).toEqual([null]));
    await start(60);
    await vi.waitFor(() => expect(seen.at(-1)?.presetMin).toBe(60));
    stop();
  });

  it.each([
    [
      'a target end earlier than the preset allows',
      { targetEndUtc: '2024-06-01T10:01:00.000Z' },
    ],
    ['a pause after the target end', { pausedAtUtc: '2024-06-01T11:00:00.000Z' }],
    ['an unknown timezone', { tz: 'Mars/Olympus' }],
  ])(
    'discards a run with %s instead of saving a bogus session (15.6)',
    async (_, bad) => {
      await start();
      await db.timerState.update('active', bad);
      expect(await complete(START + 500 * MIN)).toEqual({ status: 'none' });
      expect(await getTimerState(db)).toBeNull();
      expect(await db.sessions.count()).toBe(0);
    },
  );
});
