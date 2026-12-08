'use client';

/**
 * useSyncQueue — computes daily sync entries from local sessions and
 * enqueues them in the sync queue (Requirements 8.6, 15.4).
 *
 * Calls computeSyncEntries (pure) then writes to SyncQueueRepo.
 * Does NOT submit to the backend — that is a Phase 5 concern.
 */

import { useCallback } from 'react';
import { getDb } from '@/lib/db/db';
import { enqueueDailySummary } from '@/lib/db/syncQueue';
import { sessionsByRange } from '@/lib/db/sessions';
import { computeSyncEntries } from '@/lib/calculations/syncSummary';

export interface UseSyncQueueResult {
  /**
   * Recompute sync entries from the full session history and enqueue
   * any day that isn't already correctly queued.
   */
  enqueuePending: () => Promise<void>;
}

export function useSyncQueue(): UseSyncQueueResult {
  const enqueuePending = useCallback(async () => {
    const db = getDb();

    // Load all sessions (full history for accurate daily totals).
    const sessions = await sessionsByRange(db, {});
    const { entries } = computeSyncEntries(sessions);

    // Upsert each entry; enqueueDailySummary is idempotent — it uses
    // last-write-wins and only re-pends a synced day if the minutes changed.
    for (const entry of entries) {
      await enqueueDailySummary(db, {
        dayLocal: entry.day,
        tz: entry.tz,
        minutes: entry.minutes,
      });
    }
  }, []);

  return { enqueuePending };
}
