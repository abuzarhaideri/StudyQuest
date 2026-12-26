import type { DailySummary } from '@studyquest/shared';
import { dailyTotals, type SessionLike } from './dailyTotals';

/**
 * The daily summaries a session history amounts to: local date, timezone and
 * total minutes, and by design nothing else (Requirements 8.6, 14.3). Days
 * without a full minute of study are left out.
 */
export function computeSyncEntries(sessions: readonly SessionLike[]): DailySummary[] {
  return dailyTotals(sessions)
    .filter((total) => total.minutes > 0)
    .map(({ day, tz, minutes }) => ({ day, tz, minutes }));
}
