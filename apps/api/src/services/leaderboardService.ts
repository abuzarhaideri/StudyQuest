/**
 * Every query selects only the public fields (9.3, 14.5) and ranks in SQL (9.5), so
 * pages stay consistent with each other. The three differ only in who is included.
 */
import type { D1Database } from '@cloudflare/workers-types/experimental';
import type { LeaderboardEntry, LeaderboardQuery } from '@studyquest/shared';
import { ApiError } from '../utils/errors.ts';
import { query } from '../utils/sql.ts';

interface RankedRow {
  username: string;
  display_name: string;
  xp: number;
  streak: number;
}

const GLOBAL_RANKING = `
  SELECT u.username, u.display_name,
         u.xp_total AS xp,
         CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
  FROM users u
  ORDER BY xp DESC, streak DESC, u.username ASC
  LIMIT ? OFFSET ?`;

const FRIENDS_RANKING = `
  SELECT u.username, u.display_name,
         u.xp_total AS xp,
         CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
  FROM users u
  WHERE u.id IN (
    SELECT ?
    UNION SELECT user_id_b FROM friendships WHERE user_id_a = ? AND status = 'accepted'
    UNION SELECT user_id_a FROM friendships WHERE user_id_b = ? AND status = 'accepted'
  )
  ORDER BY xp DESC, streak DESC, u.username ASC`;

/** Returns no rows at all unless the viewer is a member. */
const GROUP_RANKING = `
  SELECT u.username, u.display_name,
         u.xp_total AS xp,
         CASE WHEN u.streak_expires_at > ? THEN u.streak_length ELSE 0 END AS streak
  FROM group_memberships viewer
  JOIN group_memberships m ON m.group_id = viewer.group_id
  JOIN users u ON u.id = m.user_id
  WHERE viewer.group_id = ? AND viewer.user_id = ?
  ORDER BY xp DESC, streak DESC, u.username ASC`;

function toEntries(rows: readonly RankedRow[], offset = 0): LeaderboardEntry[] {
  return rows.map((row, index) => ({
    rank: offset + index + 1,
    displayName: row.display_name,
    username: row.username,
    xp: row.xp,
    currentStreak: row.streak,
  }));
}

export async function globalLeaderboard(
  db: D1Database,
  { limit, offset }: LeaderboardQuery,
  nowMs: number,
): Promise<LeaderboardEntry[]> {
  const rows = await query<RankedRow>(db, GLOBAL_RANKING, [nowMs, limit, offset]);
  return toEntries(rows, offset);
}

/** The user themselves plus their accepted friends. */
export async function friendsLeaderboard(
  db: D1Database,
  userId: string,
  nowMs: number,
): Promise<LeaderboardEntry[]> {
  return toEntries(
    await query<RankedRow>(db, FRIENDS_RANKING, [nowMs, userId, userId, userId]),
  );
}

/** Answers 404 to non-members, exactly as for a group that does not exist. */
export async function groupLeaderboard(
  db: D1Database,
  groupId: string,
  viewerId: string,
  nowMs: number,
): Promise<LeaderboardEntry[]> {
  const rows = await query<RankedRow>(db, GROUP_RANKING, [nowMs, groupId, viewerId]);
  if (rows.length === 0) throw new ApiError('NOT_FOUND');
  return toEntries(rows);
}
