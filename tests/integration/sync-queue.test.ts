/**
 * Sync queue: which daily summaries still have to be delivered, for which account
 * (Requirements 8.6, 8.8, 14.3, 15.4).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import {
  markSynced,
  pendingSummaries,
  recordAttempt,
  refreshSyncQueue,
  syncedTodayCount,
} from '../../apps/web/src/lib/db/index';
import { makeSession } from '../unit/helpers/history';
import { createTestDb } from './helpers/testDb';

const ALICE = 'account-alice';
const BOB = 'account-bob';

let db: StudyQuestDatabase;
beforeEach(() => {
  db = createTestDb();
});
afterEach(async () => {
  await db.delete();
});

function put(id: string, startedAtUtc: string, durationMin = 60, tz = 'UTC') {
  return db.sessions.put(makeSession({ id, startedAtUtc, durationMin, tz }));
}

/** One 60-minute session on May 1, delivered for Alice. */
async function deliverMayFirst() {
  await put('a', '2024-05-01T10:00:00.000Z');
  await refreshSyncQueue(db);
  const sent = { day: '2024-05-01', tz: 'UTC', minutes: 60 };
  await markSynced(db, ALICE, sent);
  return sent;
}

describe('refreshSyncQueue', () => {
  it('stores only day, timezone, minutes and delivery bookkeeping (8.6, 14.3)', async () => {
    await db.sessions.put(
      makeSession({
        startedAtUtc: '2024-05-01T10:00:00.000Z',
        note: 'private',
        subjectNameSnapshot: 'private',
      }),
    );
    await refreshSyncQueue(db);
    expect(await db.syncQueue.toArray()).toStrictEqual([
      {
        id: '2024-05-01',
        dayLocal: '2024-05-01',
        tz: 'UTC',
        minutes: 60,
        status: 'pending',
        syncedAt: null,
        attempts: 0,
      },
    ]);
  });

  it('splits sessions at midnight and lists the newest day first', async () => {
    await put('a', '2024-05-01T23:00:00.000Z', 90);
    await refreshSyncQueue(db);
    expect(await pendingSummaries(db, ALICE)).toStrictEqual([
      { day: '2024-05-02', tz: 'UTC', minutes: 30 },
      { day: '2024-05-01', tz: 'UTC', minutes: 60 },
    ]);
  });

  it('leaves delivered days alone while they do not change', async () => {
    await deliverMayFirst();
    const before = await db.syncQueue.toArray();
    await refreshSyncQueue(db);
    expect(await db.syncQueue.toArray()).toEqual(before);
    expect(await pendingSummaries(db, ALICE)).toEqual([]);
  });

  it('queues a day again when its minutes were corrected, up or down (8.8)', async () => {
    await deliverMayFirst();
    await put('a', '2024-05-01T10:00:00.000Z', 20);
    await refreshSyncQueue(db);
    expect(await pendingSummaries(db, ALICE)).toEqual([
      { day: '2024-05-01', tz: 'UTC', minutes: 20 },
    ]);
  });

  it('queues a day again when only its timezone changed', async () => {
    await deliverMayFirst();
    await put('a', '2024-05-01T10:00:00.000Z', 60, 'Europe/Berlin');
    await refreshSyncQueue(db);
    expect(await pendingSummaries(db, ALICE)).toEqual([
      { day: '2024-05-01', tz: 'Europe/Berlin', minutes: 60 },
    ]);
  });

  it('forgets a day whose sessions were deleted before it was ever sent', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    await db.sessions.clear();
    await refreshSyncQueue(db);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('corrects a delivered day to 0 minutes after its sessions were deleted', async () => {
    const { day, tz } = await deliverMayFirst();
    await db.sessions.clear();
    await refreshSyncQueue(db);
    expect(await pendingSummaries(db, ALICE)).toEqual([{ day, tz, minutes: 0 }]);

    await markSynced(db, ALICE, { day, tz, minutes: 0 });
    await refreshSyncQueue(db);
    expect(await pendingSummaries(db, ALICE)).toEqual([]);
  });

  it('also corrects a day whose delivery was attempted without a known outcome', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    await recordAttempt(db, '2024-05-01');
    await db.sessions.clear();
    await refreshSyncQueue(db);
    expect((await pendingSummaries(db, ALICE)).map(({ minutes }) => minutes)).toEqual([
      0,
    ]);
  });

  it('ends up with the current history when refreshes and saves interleave', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await Promise.all([
      refreshSyncQueue(db),
      put('b', '2024-05-01T12:00:00.000Z'),
      refreshSyncQueue(db),
      db.sessions.delete('a'),
      put('c', '2024-05-01T14:00:00.000Z', 15),
      refreshSyncQueue(db),
    ]);
    expect(await pendingSummaries(db, ALICE)).toEqual([
      { day: '2024-05-01', tz: 'UTC', minutes: 75 },
    ]);
  });
});

describe('pendingSummaries', () => {
  it('offers delivered days to another account on the same device', async () => {
    const sent = await deliverMayFirst();
    expect(await pendingSummaries(db, ALICE)).toEqual([]);
    expect(await pendingSummaries(db, BOB)).toEqual([sent]);
  });

  it('leaves out days the API can never accept', async () => {
    await put('a', '1999-12-30T10:00:00.000Z');
    await put('b', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    expect((await pendingSummaries(db, ALICE)).map(({ day }) => day)).toEqual([
      '2024-05-01',
    ]);
  });
});

describe('markSynced', () => {
  it('keeps a day pending that changed while the request was under way', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    const [sent] = await pendingSummaries(db, ALICE);
    await put('b', '2024-05-01T12:00:00.000Z');
    await refreshSyncQueue(db);
    await markSynced(db, ALICE, sent!);
    expect(await pendingSummaries(db, ALICE)).toEqual([
      { day: '2024-05-01', tz: 'UTC', minutes: 120 },
    ]);
  });

  it('sends a correction for a day that disappeared while the request was under way', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    const [sent] = await pendingSummaries(db, ALICE);
    expect(await recordAttempt(db, sent!.day)).toBe(true);
    await db.sessions.clear();
    await refreshSyncQueue(db);
    await markSynced(db, ALICE, sent!);
    expect(await pendingSummaries(db, ALICE)).toEqual([
      { day: '2024-05-01', tz: 'UTC', minutes: 0 },
    ]);
  });

  it('forgets a day whose queue was cleared while the request was under way (11.4)', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    const [sent] = await pendingSummaries(db, ALICE);
    await recordAttempt(db, sent!.day);
    await db.sessions.clear();
    await db.syncQueue.clear();
    await markSynced(db, ALICE, sent!);
    await refreshSyncQueue(db);
    expect(await db.syncQueue.count()).toBe(0);
    expect(await recordAttempt(db, sent!.day)).toBe(false);
  });
});

describe('delivery bookkeeping', () => {
  it('counts attempts, and ignores days that are no longer queued', async () => {
    await put('a', '2024-05-01T10:00:00.000Z');
    await refreshSyncQueue(db);
    await recordAttempt(db, '2024-05-01');
    await recordAttempt(db, '2024-05-01');
    await recordAttempt(db, '2024-05-02');
    expect((await db.syncQueue.toArray()).map(({ attempts }) => attempts)).toEqual([2]);
  });

  it('counts the days delivered for an account in the current UTC day', async () => {
    await deliverMayFirst();
    const { syncedAt } = (await db.syncQueue.get('2024-05-01'))!;
    const deliveredAt = Date.parse(syncedAt!);
    expect(await syncedTodayCount(db, ALICE, deliveredAt)).toBe(1);
    expect(await syncedTodayCount(db, BOB, deliveredAt)).toBe(0);
    expect(await syncedTodayCount(db, ALICE, deliveredAt + 86_400_000)).toBe(0);
  });
});
