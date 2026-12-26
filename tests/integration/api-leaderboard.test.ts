/**
 * GET /v1/leaderboard/{global,friends,group/:id} against the real app and a real
 * local D1: ranking, paging, scopes, privacy and Property 12
 * (Requirements 8.11, 9.1-9.5, 9.8, 10.4, 10.5, 14.5).
 */
import type {
  LeaderboardEntry,
  LeaderboardResponse,
  SummaryResponse,
} from '@studyquest/shared';
import * as fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  START_TIME,
  expectError,
  startTestApi,
  type TestApi,
  type TestClient,
} from './helpers/testApi.ts';

let api: TestApi;
let viewer: TestClient;
beforeAll(async () => {
  api = await startTestApi();
});
beforeEach(async () => {
  await api.reset();
  viewer = await api.signIn('viewer', 'The Viewer');
});
afterAll(() => api.stop());

interface Seed {
  username: string;
  /** Ledger rows of 10 XP each. */
  days?: number;
  streak?: number;
  expired?: boolean;
}

/** Adds users in one statement each for users and ledger, bypassing summaries. */
async function seed(users: readonly Seed[]): Promise<void> {
  await api.rows(
    `INSERT INTO users (id, username, display_name, password_hash, xp_total, streak_length, streak_expires_at)
     SELECT lower(hex(randomblob(16))), value ->> 'username',
            upper(value ->> 'username'), 'no-password', value ->> 'days' * 10, value ->> 'streak',
            CASE WHEN value ->> 'expired' THEN ? ELSE ? END
     FROM json_each(?)`,
    START_TIME,
    START_TIME + 1,
    JSON.stringify(
      users.map(({ username, days = 0, streak = 0, expired = false }) => ({
        username,
        days,
        streak,
        expired,
      })),
    ),
  );
  await api.rows(
    `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
     SELECT lower(hex(randomblob(16))), users.id, value ->> 'day', 'qualifying_day', 10
     FROM json_each(?) JOIN users ON users.username = value ->> 'username'`,
    JSON.stringify(
      users.flatMap(({ username, days = 0 }) =>
        Array.from({ length: days }, (_, i) => ({ username, day: `day-${i}` })),
      ),
    ),
  );
}

async function befriend(
  a: string,
  b: string,
  status: 'pending' | 'accepted',
): Promise<void> {
  await api.rows(
    `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
     SELECT min(a.id, b.id), max(a.id, b.id), ?, a.id
     FROM users a, users b WHERE a.username = ? AND b.username = ?`,
    status,
    a,
    b,
  );
}

async function createGroup(id: string, members: readonly string[]): Promise<void> {
  await api.rows(
    `INSERT INTO groups (id, name, join_code, owner_id)
     SELECT ?, 'Group', ?, id FROM users WHERE username = ?`,
    id,
    `CODE-${id}`,
    members[0] ?? '',
  );
  await api.rows(
    `INSERT INTO group_memberships (group_id, user_id)
     SELECT ?, users.id FROM json_each(?) JOIN users ON users.username = value`,
    id,
    JSON.stringify(members),
  );
}

async function board(
  path: string,
  client: TestClient = viewer,
): Promise<LeaderboardEntry[]> {
  const res = await client.get<LeaderboardResponse>(`/v1/leaderboard/${path}`);
  expect({ status: res.status, body: res.body }).toMatchObject({ status: 200 });
  return res.body.entries;
}

const names = (entries: readonly LeaderboardEntry[]) =>
  entries.map(({ username }) => username);

describe('access', () => {
  it.each(['global', 'friends', 'group/g1'])('%s needs a session', async (path) => {
    expectError(
      await api.client().get(`/v1/leaderboard/${path}`),
      401,
      'UNAUTHENTICATED',
    );
  });

  it.each(['global', 'friends', 'group/g1'])(
    '%s is rate limited but survives a limiter outage',
    async (path) => {
      await createGroup('g1', ['viewer']);
      api.limits.RL_READ.mode = 'deny';
      const res = await viewer.get(`/v1/leaderboard/${path}`);
      expectError(res, 429, 'RATE_LIMITED');
      expect(res.headers.get('Retry-After')).toBe('60');

      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      api.limits.RL_READ.mode = 'throw';
      expect(names(await board(path))).toEqual(['viewer']);
      expect(log).toHaveBeenCalledOnce();
      log.mockRestore();
    },
  );
});

describe('response shape (9.3, 14.5)', () => {
  it.each(['global', 'friends', 'group/g1'])(
    '%s exposes exactly the public fields',
    async (path) => {
      await seed([{ username: 'bob', days: 3, streak: 2 }]);
      await befriend('viewer', 'bob', 'accepted');
      await createGroup('g1', ['bob', 'viewer']);

      const { body } = await viewer.get(`/v1/leaderboard/${path}`);
      // toStrictEqual fails on any additional key at either level.
      expect(body).toStrictEqual({
        entries: [
          {
            rank: 1,
            displayName: 'BOB',
            username: 'bob',
            xp: 30,
            currentStreak: 2,
            monthMinutes: 0,
          },
          {
            rank: 2,
            displayName: 'The Viewer',
            username: 'viewer',
            xp: 0,
            currentStreak: 0,
            monthMinutes: 0,
          },
        ],
        month: '2026-03',
        selfReported: true,
      });
    },
  );
});

describe('content', () => {
  it('reflects a submitted summary and a changed display name on the next read', async () => {
    const res = await viewer.post<SummaryResponse>('/v1/sync/summary', {
      day: '2026-03-10',
      tz: 'UTC',
      minutes: 360,
    });
    expect(res.status).toBe(200);
    expect(await board('global')).toMatchObject([
      { displayName: 'The Viewer', xp: 10, currentStreak: 1 },
    ]);

    const patch = await viewer.patch('/v1/users/me', { displayName: 'New Name' });
    expect(patch.status).toBe(200);
    for (const path of ['global', 'friends']) {
      expect(await board(path)).toMatchObject([
        { displayName: 'New Name', username: 'viewer', xp: 10 },
      ]);
    }
  });

  it('shows a lapsed streak as 0 and ranks it as 0', async () => {
    await seed([
      { username: 'lapsed', days: 1, streak: 9, expired: true },
      { username: 'steady', days: 1, streak: 1 },
    ]);
    expect(await board('global')).toMatchObject([
      { username: 'steady', currentStreak: 1 },
      { username: 'lapsed', currentStreak: 0 },
      { username: 'viewer', currentStreak: 0 },
    ]);
  });

  it('breaks XP ties by longer streak, then by username', async () => {
    await seed([
      { username: 'zed', days: 2, streak: 2 },
      { username: 'bob_1', days: 2, streak: 1 },
      { username: 'bob', days: 2, streak: 1 },
      { username: 'amy', days: 2, streak: 1 },
      { username: 'top', days: 11 },
    ]);
    const entries = await board('global');
    expect(names(entries)).toEqual(['top', 'zed', 'amy', 'bob', 'bob_1', 'viewer']);
    expect(entries.map(({ rank }) => rank)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('hours this month', () => {
  /** Stores daily totals directly, for any date. */
  async function study(username: string, days: Record<string, number>): Promise<void> {
    await api.rows(
      `INSERT INTO daily_summaries (id, user_id, day, tz, minutes)
       SELECT lower(hex(randomblob(16))), users.id, key, 'UTC', value
       FROM json_each(?) JOIN users ON users.username = ?`,
      JSON.stringify(days),
      username,
    );
  }
  const minutes = (entries: readonly LeaderboardEntry[]) =>
    Object.fromEntries(entries.map((entry) => [entry.username, entry.monthMinutes]));

  it.each(['global', 'friends', 'group/g1'])(
    '%s adds up the days of the current month only, for each user',
    async (path) => {
      await seed([{ username: 'bob' }]);
      await befriend('viewer', 'bob', 'accepted');
      await createGroup('g1', ['bob', 'viewer']);
      await study('bob', {
        '2025-03-10': 1000,
        '2026-02-28': 500,
        '2026-03-01': 90,
        '2026-03-10': 30,
        '2026-03-31': 5,
        '2026-04-01': 700,
      });
      await study('viewer', { '2026-03-09': 400 });
      expect(minutes(await board(path))).toEqual({ bob: 125, viewer: 400 });
    },
  );

  it('starts again at zero when the month changes', async () => {
    await study('viewer', { '2026-03-31': 60 });
    api.clock.now = Date.parse('2026-03-31T23:59:59.999Z');
    const march = await viewer.get<LeaderboardResponse>('/v1/leaderboard/friends');
    expect(march.body).toMatchObject({
      month: '2026-03',
      entries: [{ monthMinutes: 60 }],
    });
    api.clock.now += 1;
    const april = await viewer.get<LeaderboardResponse>('/v1/leaderboard/friends');
    expect(april.body).toMatchObject({
      month: '2026-04',
      entries: [{ monthMinutes: 0 }],
    });
  });

  it('follows a correction and does not change the ranking', async () => {
    await seed([{ username: 'leader', days: 1 }]);
    for (const total of [300, 120]) {
      const res = await viewer.post('/v1/sync/summary', {
        day: '2026-03-10',
        tz: 'UTC',
        minutes: total,
      });
      expect(res.status).toBe(200);
      const entries = await board('global');
      expect(names(entries)).toEqual(['leader', 'viewer']);
      expect(minutes(entries)).toEqual({ leader: 0, viewer: total });
    }
  });

  it('keeps each total with its user across pages', async () => {
    const users = Array.from({ length: 6 }, (_, i) => `user_${i}`);
    await seed(users.map((username) => ({ username, days: 1 })));
    for (const [i, username] of users.entries()) {
      await study(username, { '2026-03-02': i + 1 });
    }
    const pages = [
      ...(await board('global?limit=4')),
      ...(await board('global?limit=4&offset=4')),
    ];
    expect(minutes(pages)).toEqual({
      ...Object.fromEntries(users.map((username, i) => [username, i + 1])),
      viewer: 0,
    });
  });
});

describe('global paging', () => {
  const tied = Array.from({ length: 60 }, (_, i) => ({
    username: `user_${String(i).padStart(2, '0')}`,
    days: 1,
  }));

  it('walks through ties without gaps or repeats', async () => {
    await seed([...tied].reverse());
    const pages = [
      ...(await board('global?limit=25')),
      ...(await board('global?limit=25&offset=25')),
      ...(await board('global?limit=25&offset=50')),
    ];
    expect(names(pages)).toEqual([...tied.map(({ username }) => username), 'viewer']);
    expect(pages.map(({ rank }) => rank)).toEqual(pages.map((_, i) => i + 1));
    expect(await board('global?limit=25&offset=61')).toEqual([]);
  });

  it('returns 50 entries by default', async () => {
    await seed(tied);
    expect(await board('global')).toHaveLength(50);
  });

  it.each([
    ['limit=0', 'limit'],
    ['limit=101', 'limit'],
    ['limit=ten', 'limit'],
    ['offset=-1', 'offset'],
    ['offset=1.5', 'offset'],
  ])('rejects %s', async (search, field) => {
    const error = expectError(
      await viewer.get(`/v1/leaderboard/global?${search}`),
      400,
      'VALIDATION_ERROR',
    );
    expect(Object.keys(error.fields ?? {})).toEqual([field]);
  });
});

describe('friends scope (9.2)', () => {
  it('ranks me and my accepted friends, whoever asked first', async () => {
    await seed(
      [
        'asked_me',
        'i_asked',
        'pending_in',
        'pending_out',
        'friend_of_friend',
        'nobody',
      ].map((username, i) => ({ username, days: i + 1 })),
    );
    await befriend('asked_me', 'viewer', 'accepted');
    await befriend('viewer', 'i_asked', 'accepted');
    await befriend('pending_in', 'viewer', 'pending');
    await befriend('viewer', 'pending_out', 'pending');
    await befriend('i_asked', 'friend_of_friend', 'accepted');

    const entries = await board('friends');
    expect(names(entries)).toEqual(['i_asked', 'asked_me', 'viewer']);
    expect(entries.map(({ rank }) => rank)).toEqual([1, 2, 3]);

    await api.rows(`DELETE FROM friendships WHERE status = 'accepted'`);
    expect(names(await board('friends'))).toEqual(['viewer']);
  });
});

describe('group scope (10.4, 10.5)', () => {
  it('ranks only the members of that group', async () => {
    await seed([
      { username: 'mate', days: 2 },
      { username: 'other', days: 5 },
      { username: 'outsider', days: 9 },
    ]);
    await createGroup('g1', ['mate', 'viewer']);
    await createGroup('g2', ['other', 'viewer', 'mate']);
    expect(names(await board('group/g1'))).toEqual(['mate', 'viewer']);
    expect(names(await board('group/g2'))).toEqual(['other', 'mate', 'viewer']);
  });

  it('answers a non-member exactly as for an unknown group', async () => {
    await seed([{ username: 'owner', days: 1 }]);
    await createGroup('g1', ['owner']);
    const foreign = await viewer.get('/v1/leaderboard/group/g1');
    expectError(foreign, 404, 'NOT_FOUND');
    const unknown = await viewer.get('/v1/leaderboard/group/none');
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual(foreign.body);
  });

  it('shuts out a removed member at once', async () => {
    await seed([{ username: 'owner' }]);
    await createGroup('g1', ['owner', 'viewer']);
    expect(await board('group/g1')).toHaveLength(2);
    await api.rows(
      `DELETE FROM group_memberships
       WHERE user_id = (SELECT id FROM users WHERE username = 'viewer')`,
    );
    expectError(await viewer.get('/v1/leaderboard/group/g1'), 404, 'NOT_FOUND');
  });
});

describe('Property 12: deterministic ordering', () => {
  const username = fc
    .string({
      unit: fc.constantFrom(...'abyz019_'),
      minLength: 3,
      maxLength: 5,
    })
    .filter((name) => name !== 'viewer');

  it('orders by XP desc, streak desc, username asc on every board and page size', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(
          fc.record({
            username,
            days: fc.integer({ min: 0, max: 2 }),
            streak: fc.integer({ min: 0, max: 2 }),
            expired: fc.boolean(),
          }),
          { selector: (user) => user.username, maxLength: 14 },
        ),
        fc.integer({ min: 3, max: 6 }),
        async (users, limit) => {
          await api.rows(`DELETE FROM users WHERE username <> 'viewer'`);
          await seed(users);
          await createGroup('all', ['viewer', ...users.map((user) => user.username)]);
          await api.rows(
            `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
             SELECT min(me.id, u.id), max(me.id, u.id), 'accepted', me.id
             FROM users me JOIN users u ON u.id <> me.id WHERE me.username = 'viewer'`,
          );

          const expected = [
            { username: 'viewer', xp: 0, currentStreak: 0 },
            ...users.map((user) => ({
              username: user.username,
              xp: user.days * 10,
              currentStreak: user.expired ? 0 : user.streak,
            })),
          ]
            .sort(
              (a, b) =>
                b.xp - a.xp ||
                b.currentStreak - a.currentStreak ||
                (a.username < b.username ? -1 : 1),
            )
            .map((entry, i) => ({ ...entry, rank: i + 1 }));

          const paged: LeaderboardEntry[] = [];
          for (let offset = 0; offset < expected.length; offset += limit) {
            const page = await board(`global?limit=${limit}&offset=${offset}`);
            expect(page.length).toBeLessThanOrEqual(limit);
            paged.push(...page);
          }
          expect(paged).toMatchObject(expected);
          expect(await board('group/all')).toEqual(paged);
          expect(await board('friends')).toEqual(paged);

          await api.rows(`DELETE FROM groups`);
        },
      ),
      { numRuns: 100 },
    );
  }, 60_000);
});
