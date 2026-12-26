'use client';

import { useEffect, useRef } from 'react';
import type { LeaderboardResponse } from '@studyquest/shared';
import { useCloudQuery, type CloudQuery } from '@/lib/api/useCloudQuery';
import { useSync } from '@/features/sync/SyncProvider';

/**
 * A leaderboard that reloads once the background sync has delivered new totals;
 * right after signing in it would otherwise show the user's score without them.
 */
export function useLeaderboard(
  load: () => Promise<LeaderboardResponse>,
): CloudQuery<LeaderboardResponse> {
  const query = useCloudQuery(load);
  const { reload } = query;
  const { sync } = useSync();
  const deliveries = sync?.deliveries ?? 0;
  const syncing = sync?.phase === 'syncing';
  const shown = useRef(deliveries);

  useEffect(() => {
    if (syncing || deliveries === shown.current) return;
    shown.current = deliveries;
    void reload();
  }, [syncing, deliveries, reload]);

  return query;
}
