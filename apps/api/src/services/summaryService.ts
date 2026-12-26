import type { D1Database } from '@cloudflare/workers-types/experimental';
import {
  MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY,
  computeProgress,
  isQualifyingDay,
  localDayOf,
  streakExpiresAt,
  type DailySummary,
  type SummaryResponse,
} from '@studyquest/shared';
import { newId } from '../utils/crypto.ts';
import { ApiError } from '../utils/errors.ts';
import { batch, isConstraintError, query, queryFirst } from '../utils/sql.ts';

const DAY_MS = 86_400_000;
const MAX_ATTEMPTS = 5;

interface SyncState {
  sync_version: number;
  sync_day: string;
  sync_count: number;
}

/**
 * Stores one day's minutes (last submission wins) and rebuilds the user's XP ledger
 * and streak from their whole stored history, so corrections in either direction
 * flow through and nothing can be awarded twice (8.7-8.10).
 */
export async function submitSummary(
  db: D1Database,
  userId: string,
  summary: DailySummary,
  nowMs: number,
): Promise<SummaryResponse> {
  if (summary.day > localDayOf(nowMs, summary.tz)) {
    throw new ApiError('INVALID_SUMMARY', {
      fields: { day: 'This day has not started yet in that timezone.' },
    });
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (await tryCommit(db, userId, summary, nowMs)) {
      return { accepted: true, qualifying: isQualifyingDay(summary.minutes) };
    }
  }
  throw new ApiError('SERVICE_UNAVAILABLE', { retryAfterSeconds: 1 });
}

/** False when another submission by the same user committed first; nothing is written. */
async function tryCommit(
  db: D1Database,
  userId: string,
  summary: DailySummary,
  nowMs: number,
): Promise<boolean> {
  // The version must be read before the history: a commit landing between the two
  // reads then makes this attempt stale instead of slipping by unnoticed.
  const state = await queryFirst<SyncState>(
    db,
    'SELECT sync_version, sync_day, sync_count FROM users WHERE id = ?',
    [userId],
  );
  if (!state) throw new ApiError('UNAUTHENTICATED');

  const now = new Date(nowMs).toISOString();
  const utcDay = now.slice(0, 10);
  const usedToday = state.sync_day === utcDay ? state.sync_count : 0;
  if (usedToday >= MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY) {
    throw new ApiError('SUBMISSION_LIMIT_EXCEEDED', {
      retryAfterSeconds: Math.ceil((DAY_MS - (nowMs % DAY_MS)) / 1000),
    });
  }

  const stored = await query<DailySummary>(
    db,
    'SELECT day, tz, minutes FROM daily_summaries WHERE user_id = ?',
    [userId],
  );
  const { awards, latestRun } = computeProgress([
    ...stored.filter(({ day }) => day !== summary.day),
    summary,
  ]);
  const awardsJson = JSON.stringify(awards);

  try {
    await batch(db, [
      {
        // A stale version becomes -1, which the column's CHECK rejects, and that
        // rolls back the whole batch.
        sql: `UPDATE users
              SET sync_version = CASE WHEN sync_version = ? THEN sync_version + 1 ELSE -1 END,
                  sync_day = ?, sync_count = ?, streak_length = ?, streak_expires_at = ?,
                  xp_total = ?
              WHERE id = ?`,
        params: [
          state.sync_version,
          utcDay,
          usedToday + 1,
          latestRun?.length ?? 0,
          latestRun ? streakExpiresAt(latestRun) : 0,
          awards.reduce((sum, { xp }) => sum + xp, 0),
          userId,
        ],
      },
      {
        sql: `INSERT INTO daily_summaries (id, user_id, day, tz, minutes, submitted_at)
              VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT (user_id, day) DO UPDATE SET
                tz = excluded.tz,
                minutes = excluded.minutes,
                submitted_at = excluded.submitted_at`,
        params: [newId(), userId, summary.day, summary.tz, summary.minutes, now],
      },
      // Only awards that changed are written, because D1 allows a limited number of
      // written rows per day. One JSON parameter keeps each of these a single statement
      // however long the history is; D1 allows only 100 bound parameters per statement.
      {
        sql: `DELETE FROM xp_ledger
              WHERE user_id = ? AND (day, kind) NOT IN (
                SELECT value ->> 'day', value ->> 'kind' FROM json_each(?)
              )`,
        params: [userId, awardsJson],
      },
      {
        // SQLite needs "WHERE true" to tell this ON CONFLICT from a join condition.
        sql: `INSERT INTO xp_ledger (id, user_id, day, kind, xp, created_at)
              SELECT lower(hex(randomblob(16))), ?, value ->> 'day', value ->> 'kind',
                     value ->> 'xp', ?
              FROM json_each(?)
              WHERE true
              ON CONFLICT (user_id, day, kind) DO UPDATE SET xp = excluded.xp
                WHERE xp <> excluded.xp`,
        params: [userId, now, awardsJson],
      },
    ]);
    return true;
  } catch (error) {
    if (isConstraintError(error, 'CHECK', 'sync_version')) return false;
    // The account was deleted while this request was running.
    if (isConstraintError(error, 'FOREIGN KEY')) throw new ApiError('UNAUTHENTICATED');
    throw error;
  }
}
