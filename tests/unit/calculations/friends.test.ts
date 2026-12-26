import { describe, expect, it } from 'vitest';
import type { LeaderboardResponse } from '@studyquest/shared';
import { rankFriends } from '../../../apps/web/src/lib/calculations/friends';

const user = (username: string) => ({
  username,
  displayName: username.toUpperCase(),
});

const board = (minutes: Record<string, number>): LeaderboardResponse => ({
  month: '2026-12',
  selfReported: true,
  entries: Object.entries(minutes).map(([username, monthMinutes], index) => ({
    rank: index + 1,
    username,
    displayName: username.toUpperCase(),
    xp: 0,
    currentStreak: 3,
    monthMinutes,
  })),
});

const names = (rows: ReturnType<typeof rankFriends>) =>
  rows.map((row) => row.user.username);

describe('rankFriends', () => {
  it('puts the longest study time first and equal ones by name', () => {
    const rows = rankFriends(
      [user('c'), user('b'), user('a')],
      board({ me: 900, a: 60, b: 60, c: 300 }),
    );
    expect(names(rows)).toEqual(['c', 'a', 'b']);
    expect(rows[0]?.score).toMatchObject({ monthMinutes: 300, currentStreak: 3 });
  });

  it('puts friends the leaderboard does not have behind those with no minutes', () => {
    const rows = rankFriends([user('a'), user('b')], board({ b: 0 }));
    expect(names(rows)).toEqual(['b', 'a']);
    expect(rows[1]?.score).toBeNull();
  });

  it('lists everyone by name without a leaderboard', () => {
    const rows = rankFriends([user('b'), user('a')], null);
    expect(names(rows)).toEqual(['a', 'b']);
    expect(rows.every(({ score }) => score === null)).toBe(true);
  });
});
