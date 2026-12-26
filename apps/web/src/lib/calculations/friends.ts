/** Friends in the order of their study time this month (pure). */
import type { LeaderboardResponse, PublicUser } from '@studyquest/shared';

export interface FriendRow {
  user: PublicUser;
  /** Null as long as the leaderboard has not been read. */
  score: { monthMinutes: number; currentStreak: number } | null;
}

/** Longest study time first, then by name; without a leaderboard only by name. */
export function rankFriends(
  friends: readonly PublicUser[],
  board: LeaderboardResponse | null,
): FriendRow[] {
  const scores = new Map(board?.entries.map((entry) => [entry.username, entry]));
  return friends
    .map((user) => ({ user, score: scores.get(user.username) ?? null }))
    .sort(
      (a, b) =>
        (b.score?.monthMinutes ?? -1) - (a.score?.monthMinutes ?? -1) ||
        a.user.displayName.localeCompare(b.user.displayName),
    );
}
