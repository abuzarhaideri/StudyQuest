/**
 * Every query selects only the public fields (9.3, 14.5) and ranks in SQL (9.5), so
 * pages stay consistent with each other. The three differ only in who is included.
 */
import type { D1Database } from '@cloudflare/workers-types/experimental';
import type {
  LeaderboardEntry,
  LeaderboardQuery,
  LeaderboardResponse,
} from '@studyquest/shared';
import { ApiError } from '../utils/errors.ts';
import { query } from '../utils/sql.ts';

interface RankedRow {
  username: string;
  display_name: string;
  xp: number;
  streak: number;
  month_minutes: number;
}

/*
 * The minutes of the month are added to users who are already ranked and paged, so the
 * daily totals of people who are not on the page are never read.
 */

const GLOBAL_RANKING = `
  SELECT ranked.username, ranked.display_name, ranked.xp, ranked.streak,
         (SELECT COALESCE(SUM(d.minutes), 0) FROM daily_summaries d
          WHERE d.user_id = ranked.id AND d.day BETWEEN ? AND ?) AS month_minutes
  FROM (
    SELECT u.id, u.username, u.display_name, u.xp_total AS xp,
           CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
    FROM users u
    ORDER BY xp DESC, streak DESC, u.username ASC
    LIMIT ? OFFSET ?
  ) ranked
  ORDER BY ranked.xp DESC, ranked.streak DESC, ranked.username ASC`;

const FRIENDS_RANKING = `
  SELECT ranked.username, ranked.display_name, ranked.xp, ranked.streak,
         (SELECT COALESCE(SUM(d.minutes), 0) FROM daily_summaries d
          WHERE d.user_id = ranked.id AND d.day BETWEEN ? AND ?) AS month_minutes
  FROM (
    SELECT u.id, u.username, u.display_name, u.xp_total AS xp,
           CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
    FROM users u
    WHERE u.id IN (
      SELECT ?
      UNION SELECT user_id_b FROM friendships WHERE user_id_a = ? AND status = 'accepted'
      UNION SELECT user_id_a FROM friendships WHERE user_id_b = ? AND status = 'accepted'
    )
  ) ranked
  ORDER BY ranked.xp DESC, ranked.streak DESC, ranked.username ASC`;

/** Returns no rows at all unless the viewer is a member. */
const GROUP_RANKING = `
  SELECT ranked.username, ranked.display_name, ranked.xp, ranked.streak,
         (SELECT COALESCE(SUM(d.minutes), 0) FROM daily_summaries d
          WHERE d.user_id = ranked.id AND d.day BETWEEN ? AND ?) AS month_minutes
  FROM (
    SELECT u.id, u.username, u.display_name, u.xp_total AS xp,
           CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
    FROM group_memberships viewer
    JOIN group_memberships m ON m.group_id = viewer.group_id
    JOIN users u ON u.id = m.user_id
    WHERE viewer.group_id = ? AND viewer.user_id = ?
  ) ranked
  ORDER BY ranked.xp DESC, ranked.streak DESC, ranked.username ASC`;

/**
 * The month every row is measured over, 'YYYY-MM'. In UTC, so that all rows cover the
 * same dates wherever their owners live; the response names it.
 */
function monthOf(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}

/** First and last possible day key of a month. Compared as text, so 31 suits them all. */
function monthDays(month: string): [first: string, last: string] {
  return [`${month}-01`, `${month}-31`];
}

/** The parameters every ranking starts with. */
function periodParams(nowMs: number): [first: string, last: string, nowMs: number] {
  return [...monthDays(monthOf(nowMs)), nowMs];
}

function toResponse(
  rows: readonly RankedRow[],
  nowMs: number,
  offset = 0,
): LeaderboardResponse {
  return { entries: toEntries(rows, offset), month: monthOf(nowMs), selfReported: true };
}

function toEntries(rows: readonly RankedRow[], offset: number): LeaderboardEntry[] {
  return rows.map((row, index) => ({
    rank: offset + index + 1,
    displayName: row.display_name,
    username: row.username,
    xp: row.xp,
    currentStreak: row.streak,
    monthMinutes: row.month_minutes,
  }));
}

export async function globalLeaderboard(
  db: D1Database,
  { limit, offset }: LeaderboardQuery,
  nowMs: number,
): Promise<LeaderboardResponse> {
  const params = [...periodParams(nowMs), limit, offset];
  return toResponse(await query<RankedRow>(db, GLOBAL_RANKING, params), nowMs, offset);
}

/** The user themselves plus their accepted friends. */
export async function friendsLeaderboard(
  db: D1Database,
  userId: string,
  nowMs: number,
): Promise<LeaderboardResponse> {
  const params = [...periodParams(nowMs), userId, userId, userId];
  return toResponse(await query<RankedRow>(db, FRIENDS_RANKING, params), nowMs);
}

/** Answers 404 to non-members, exactly as for a group that does not exist. */
export async function groupLeaderboard(
  db: D1Database,
  groupId: string,
  viewerId: string,
  nowMs: number,
): Promise<LeaderboardResponse> {
  const params = [...periodParams(nowMs), groupId, viewerId];
  const rows = await query<RankedRow>(db, GROUP_RANKING, params);
  if (rows.length === 0) throw new ApiError('NOT_FOUND');
  return toResponse(rows, nowMs);
}
