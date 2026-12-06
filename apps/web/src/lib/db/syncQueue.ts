/**
 * Sync-queue repository (Requirements 8.6, 15.4; design §3.1).
 *
 * Entries are keyed by local day and contain ONLY {dayLocal, tz,
 * minutes} plus delivery bookkeeping (status, syncedAt, attempts).
 * No session, subject, topic, note or analytics field can be stored
 * here — this is the single cloud-bound data path (14.3).
 */

import { MAX_DAILY_MINUTES } from '@studyquest/shared';
import type { StudyQuestDatabase } from './db';
import { assertValidTimezone, isValidDayKey } from './dayKey';
import { RepositoryError } from './errors';
import type { SyncQueueRecord } from './schema';

export interface SyncQueueInput {
  dayLocal: string;
  tz: string;
  minutes: number;
}

function assertInput(input: SyncQueueInput): void {
  if (!isValidDayKey(input.dayLocal)) {
    throw new RepositoryError(
      `dayLocal must be a real YYYY-MM-DD date (got "${input.dayLocal}").`,
      'VALIDATION',
    );
  }
  assertValidTimezone(input.tz);
  if (
    !Number.isInteger(input.minutes) ||
    input.minutes < 0 ||
    input.minutes > MAX_DAILY_MINUTES
  ) {
    throw new RepositoryError(
      `minutes must be an integer between 0 and ${MAX_DAILY_MINUTES}.`,
      'VALIDATION',
    );
  }
}

/** Upserts the entry for a local day (last write wins; 8.8). */
export async function enqueueDailySummary(
  db: StudyQuestDatabase,
  input: SyncQueueInput,
): Promise<SyncQueueRecord> {
  assertInput(input);
  return db.transaction('rw', db.syncQueue, async () => {
    const existing = await db.syncQueue.get(input.dayLocal);
    const record: SyncQueueRecord = {
      id: input.dayLocal,
      dayLocal: input.dayLocal,
      tz: input.tz,
      minutes: input.minutes,
      status: existing?.status ?? 'pending',
      syncedAt: existing?.syncedAt ?? null,
      attempts: existing?.attempts ?? 0,
      // A corrected total for an already-synced day must re-sync.
      ...(existing?.status === 'synced' && existing.minutes !== input.minutes
        ? { status: 'pending' as const }
        : {}),
    };
    await db.syncQueue.put(record);
    return record;
  });
}

export function listPending(db: StudyQuestDatabase): Promise<SyncQueueRecord[]> {
  return db.syncQueue.where('status').equals('pending').sortBy('dayLocal');
}

export function listAll(db: StudyQuestDatabase): Promise<SyncQueueRecord[]> {
  return db.syncQueue.orderBy('dayLocal').toArray();
}

/** Marks a day as delivered (idempotent; 8.9). */
export async function markSynced(
  db: StudyQuestDatabase,
  dayLocal: string,
): Promise<void> {
  const now = new Date().toISOString();
  await db.syncQueue.update(dayLocal, { status: 'synced', syncedAt: now });}

/** Records a delivery attempt (retry bookkeeping, 15.4). */
export async function recordAttempt(
  db: StudyQuestDatabase,
  dayLocal: string,
): Promise<void> {
  const existing = await db.syncQueue.get(dayLocal);
  if (!existing) {
    throw new RepositoryError(
      `No sync-queue entry for ${dayLocal}.`,
      'NOT_FOUND',
    );
  }
  await db.syncQueue.update(dayLocal, { attempts: existing.attempts + 1 });
}

export async function removeEntry(
  db: StudyQuestDatabase,
  dayLocal: string,
): Promise<void> {
  const existing = await db.syncQueue.get(dayLocal);
  if (!existing) {
    throw new RepositoryError(
      `No sync-queue entry for ${dayLocal}.`,
      'NOT_FOUND',
    );
  }
  await db.syncQueue.delete(dayLocal);
}

/** Removes every successfully-synced entry (housekeeping). */
export async function clearSynced(db: StudyQuestDatabase): Promise<number> {
  return db.syncQueue.where('status').equals('synced').delete();
}
