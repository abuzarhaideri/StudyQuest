/**
 * Sync-queue repository (Requirements 8.6, 15.4; design §3.1).
 *
 * One entry per local day with {dayLocal, tz, minutes} plus delivery bookkeeping.
 * No session, subject, topic, note or analytics field is stored here: this is the
 * single cloud-bound data path (14.3).
 */

import { DailySummaryRequest, type DailySummary } from '@studyquest/shared';
import { computeSyncEntries } from '../calculations/syncSummary';
import type { StudyQuestDatabase } from './db';
import type { SyncQueueRecord } from './schema';

const NOT_DELIVERED = { status: 'pending', syncedAt: null, attempts: 0 } as const;

function toSummary({ dayLocal, tz, minutes }: SyncQueueRecord): DailySummary {
  return { day: dayLocal, tz, minutes };
}

/** An attempt whose response got lost may have been stored, so it counts as delivered. */
function mayBeOnServer(record: SyncQueueRecord): boolean {
  return record.syncedAt !== null || record.attempts > 0;
}

/**
 * Brings the queue in line with the full session history. Days whose minutes or
 * timezone changed become pending again; days that lost all their study time are
 * corrected to 0 minutes if the server may know them, and dropped otherwise.
 *
 * Reading and writing share one transaction, so a session saved meanwhile (also in
 * another tab) can never be overwritten with an outdated total.
 */
export async function refreshSyncQueue(db: StudyQuestDatabase): Promise<void> {
  await db.transaction('rw', db.sessions, db.syncQueue, async () => {
    const [sessions, records] = await Promise.all([
      db.sessions.toArray(),
      db.syncQueue.toArray(),
    ]);
    const queued = new Map(records.map((record) => [record.dayLocal, record]));
    const changed: SyncQueueRecord[] = [];

    for (const { day, tz, minutes } of computeSyncEntries(sessions)) {
      const existing = queued.get(day);
      queued.delete(day);
      if (existing?.minutes === minutes && existing.tz === tz) continue;
      changed.push({
        ...(existing ?? { id: day, dayLocal: day, ...NOT_DELIVERED }),
        tz,
        minutes,
        status: 'pending',
      });
    }

    const emptied = [...queued.values()];
    for (const record of emptied.filter(mayBeOnServer)) {
      if (record.minutes !== 0)
        changed.push({ ...record, minutes: 0, status: 'pending' });
    }

    await db.syncQueue.bulkPut(changed);
    await db.syncQueue.bulkDelete(
      emptied.filter((record) => !mayBeOnServer(record)).map(({ id }) => id),
    );
  });
}

/**
 * Summaries not yet delivered for this account, newest day first. Days the API can
 * never accept (such as dates from a badly set clock) are left out, because they
 * would use up the daily submission limit for nothing.
 */
export async function pendingSummaries(
  db: StudyQuestDatabase,
  accountId: string,
): Promise<DailySummary[]> {
  const records = await db.syncQueue.toArray();
  return records
    .filter(
      (record) => record.status === 'pending' || record.syncedAccountId !== accountId,
    )
    .map(toSummary)
    .filter((summary) => DailySummaryRequest.safeParse(summary).success)
    .sort((a, b) => (a.day < b.day ? 1 : -1));
}

/**
 * Records that `sent` was accepted for the account. The day only counts as synced if
 * it still has the values that were sent; if it changed while the request was under
 * way, it stays pending so that the correction follows. A missing record means that the
 * user deleted the data on this device, which must not change the online score (11.4).
 */
export async function markSynced(
  db: StudyQuestDatabase,
  accountId: string,
  sent: DailySummary,
): Promise<void> {
  await db.transaction('rw', db.syncQueue, async () => {
    const existing = await db.syncQueue.get(sent.day);
    if (!existing) return;
    const unchanged = existing.minutes === sent.minutes && existing.tz === sent.tz;
    await db.syncQueue.put({
      ...existing,
      status: unchanged ? 'synced' : 'pending',
      syncedAt: new Date().toISOString(),
      syncedAccountId: accountId,
    });
  });
}

/**
 * Counts a delivery attempt (15.4). Call it before sending, see `mayBeOnServer`.
 * Returns false, and nothing may be sent, if the day is no longer in the queue.
 */
export async function recordAttempt(
  db: StudyQuestDatabase,
  day: string,
): Promise<boolean> {
  const found = await db.syncQueue
    .where('id')
    .equals(day)
    .modify((record) => {
      record.attempts += 1;
    });
  return found > 0;
}

/** How many days were delivered for this account during the current UTC day. */
export async function syncedTodayCount(
  db: StudyQuestDatabase,
  accountId: string,
  nowMs: number,
): Promise<number> {
  const utcDay = new Date(nowMs).toISOString().slice(0, 10);
  return db.syncQueue
    .filter(
      (record) =>
        record.syncedAccountId === accountId && record.syncedAt?.slice(0, 10) === utcDay,
    )
    .count();
}
