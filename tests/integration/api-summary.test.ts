/**
 * POST /v1/sync/summary against the real app and a real local D1:
 * validation, corrections, limits, concurrency, streak lifetime, timezones and
 * Property 11 (Requirements 8.1-8.13, 14.7, 15.4).
 */
import {
  addDays,
  type DailySummary,
  type LeaderboardResponse,
  type SummaryResponse,
} from '@studyquest/shared';
import * as fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitSummary } from '../../apps/api/src/services/summaryService.ts';
import {
  expectError,
  startTestApi,
  type TestApi,
  type TestClient,
} from './helpers/testApi.ts';

const PATH = '/v1/sync/summary';

let api: TestApi;
beforeAll(async () => {
  api = await startTestApi();
});
beforeEach(() => api.reset());
afterAll(() => api.stop());

function summary(day: string, minutes = 360, tz = 'UTC'): DailySummary {
  return { day, tz, minutes };
}

/** `count` consecutive qualifying days starting at `first`. */
function run(first: string, count: number, tz = 'UTC'): DailySummary[] {
  return Array.from({ length: count }, (_, i) => summary(addDays(first, i), 360, tz));
}

async function submit(client: TestClient, ...entries: DailySummary[]): Promise<void> {
  for (const entry of entries) {
    const res = await client.post<SummaryResponse>(PATH, entry);
    expect({ entry, status: res.status, body: res.body }).toEqual({
      entry,
      status: 200,
      body: { accepted: true, qualifying: entry.minutes >= 360 },
    });
  }
}

async function userId(username: string): Promise<string> {
  const [row] = await api.rows<{ id: string }>(
    'SELECT id FROM users WHERE username = ?',
    username,
  );
  if (!row) throw new Error(`no user ${username}`);
  return row.id;
}

function storedDays(username: string): Promise<DailySummary[]> {
  return api.rows<DailySummary>(
    `SELECT day, tz, minutes FROM daily_summaries
     WHERE user_id = (SELECT id FROM users WHERE username = ?) ORDER BY day`,
    username,
  );
}

interface LedgerRow {
  day: string;
  kind: string;
  xp: number;
}

function ledger(username: string): Promise<LedgerRow[]> {
  return api.rows<LedgerRow>(
    `SELECT day, kind, xp FROM xp_ledger
     WHERE user_id = (SELECT id FROM users WHERE username = ?) ORDER BY day, kind`,
    username,
  );
}

interface SyncColumns {
  sync_version: number;
  sync_day: string;
  sync_count: number;
  streak_length: number;
  streak_expires_at: number;
}

async function syncColumns(username: string): Promise<SyncColumns | undefined> {
  const [row] = await api.rows<SyncColumns>(
    `SELECT sync_version, sync_day, sync_count, streak_length, streak_expires_at
     FROM users WHERE username = ?`,
    username,
  );
  return row;
}

/** XP and streak exactly as other people see them. */
async function standing(client: TestClient): Promise<{ xp: number; streak: number }> {
  const { body } = await client.get<LeaderboardResponse>('/v1/leaderboard/friends');
  const [entry, ...others] = body.entries;
  expect(others).toEqual([]);
  return { xp: entry?.xp ?? NaN, streak: entry?.currentStreak ?? NaN };
}

describe('writes', () => {
  it('touches only the awards that changed, whatever the length of the history', async () => {
    const alice = await api.signIn('alice');
    for (let day = 1; day <= 9; day++) await submit(alice, summary(`2026-03-0${day}`));
    const rows = () =>
      api.rows<{ day: string; kind: string; id: string }>(
        'SELECT day, kind, id FROM xp_ledger ORDER BY day, kind',
      );
    const before = await rows();
    expect(before).toHaveLength(10);

    await submit(alice, summary('2026-03-10', 20));
    await submit(alice, summary('2026-03-09', 500));
    expect(await rows()).toEqual(before);

    // Without the 9th, its award goes and the others stay as they are.
    await submit(alice, summary('2026-03-09', 0));
    expect(await rows()).toEqual(before.filter(({ day }) => day !== '2026-03-09'));
  });
});

describe('validation', () => {
  it('needs a session', async () => {
    expectError(
      await api.client().post(PATH, summary('2026-03-10')),
      401,
      'UNAUTHENTICATED',
    );
  });

  it.each<[string, unknown, string]>([
    ['more than 1440 minutes', { ...summary('2026-03-10'), minutes: 1441 }, 'minutes'],
    ['negative minutes', { ...summary('2026-03-10'), minutes: -1 }, 'minutes'],
    ['fractional minutes', { ...summary('2026-03-10'), minutes: 360.5 }, 'minutes'],
    ['minutes as text', { ...summary('2026-03-10'), minutes: '360' }, 'minutes'],
    ['missing minutes', { day: '2026-03-10', tz: 'UTC' }, 'minutes'],
    ['an impossible date', summary('2026-02-30'), 'day'],
    ['a malformed date', summary('2026-3-1'), 'day'],
    ['a timestamp', summary('2026-03-10T00:00:00Z'), 'day'],
    ['an unknown timezone', summary('2026-03-10', 360, 'Mars/Olympus'), 'tz'],
    ['a raw offset as timezone', summary('2026-03-10', 360, '+05:30'), 'tz'],
    ['a client-side xp field', { ...summary('2026-03-10'), xp: 9999 }, 'xp'],
    ['a client-side streak field', { ...summary('2026-03-10'), streak: 99 }, 'streak'],
  ])('rejects %s and stores nothing', async (_name, body, field) => {
    const alice = await api.signIn('alice');
    const error = expectError(await alice.post(PATH, body), 400, 'INVALID_SUMMARY');
    expect(Object.keys(error.fields ?? {})).toEqual([field]);
    expect(await storedDays('alice')).toEqual([]);
    expect(await syncColumns('alice')).toMatchObject({ sync_version: 0, sync_count: 0 });
  });

  it('accepts both ends of the minutes range', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, summary('2026-03-09', 0), summary('2026-03-10', 1440));
    expect(await storedDays('alice')).toEqual([
      summary('2026-03-09', 0),
      summary('2026-03-10', 1440),
    ]);
  });

  it('judges "future" by the local day of the submitted timezone', async () => {
    const alice = await api.signIn('alice');
    // 12:00 UTC on the 10th: already the 11th in Kiritimati, just the 10th at UTC-12.
    const error = expectError(
      await alice.post(PATH, summary('2026-03-11')),
      400,
      'INVALID_SUMMARY',
    );
    expect(Object.keys(error.fields ?? {})).toEqual(['day']);
    await submit(alice, summary('2026-03-11', 360, 'Pacific/Kiritimati'));
    await submit(alice, summary('2026-03-10', 360, 'Etc/GMT+12'));

    api.clock.now -= 1;
    expectError(
      await alice.post(PATH, summary('2026-03-10', 360, 'Etc/GMT+12')),
      400,
      'INVALID_SUMMARY',
    );
  });
});

describe('rate limiter', () => {
  it('counts per user and per IP and answers 429 with Retry-After', async () => {
    const alice = await api.signIn('alice');
    alice.ip = '198.51.100.7';
    api.limits.RL_SYNC.maxPerKey = 1;
    await submit(alice, summary('2026-03-10'));
    const res = await alice.post(PATH, summary('2026-03-10'));
    expectError(res, 429, 'RATE_LIMITED');
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(new Set(api.limits.RL_SYNC.keys)).toEqual(
      new Set(['ip:198.51.100.7', `user:${await userId('alice')}`]),
    );
    const bob = await api.signIn('bob');
    bob.ip = '198.51.100.8';
    await submit(bob, summary('2026-03-10'));
    const carol = await api.signIn('carol');
    carol.ip = alice.ip;
    expectError(await carol.post(PATH, summary('2026-03-10')), 429, 'RATE_LIMITED');
  });

  it('fails closed when the limiter is missing', async () => {
    const alice = await api.signIn('alice');
    api.limits.RL_SYNC.mode = 'missing';
    expectError(
      await alice.post(PATH, summary('2026-03-10')),
      503,
      'SERVICE_UNAVAILABLE',
    );
    expect(await storedDays('alice')).toEqual([]);
  });
});

describe('XP and corrections', () => {
  it('awards 10 XP from 360 minutes and nothing below', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, summary('2026-03-10', 359));
    expect(await standing(alice)).toEqual({ xp: 0, streak: 0 });
    await submit(alice, summary('2026-03-10', 360));
    expect(await standing(alice)).toEqual({ xp: 10, streak: 1 });
  });

  it('adds 50 XP at day 7 and again at day 14, on those days', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-02-25', 6));
    expect((await standing(alice)).xp).toBe(60);
    await submit(alice, ...run('2026-03-03', 1));
    expect((await standing(alice)).xp).toBe(120);
    await submit(alice, ...run('2026-03-04', 6));
    expect((await standing(alice)).xp).toBe(180);
    await submit(alice, ...run('2026-03-10', 1));
    expect(await standing(alice)).toEqual({ xp: 240, streak: 14 });

    const bonuses = (await ledger('alice')).filter(({ kind }) => kind === 'streak_bonus');
    expect(bonuses).toEqual([
      { day: '2026-03-03', kind: 'streak_bonus', xp: 50 },
      { day: '2026-03-10', kind: 'streak_bonus', xp: 50 },
    ]);
  });

  it('is idempotent for repeated submissions', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-03-04', 7));
    const before = [await storedDays('alice'), await ledger('alice')];
    await submit(alice, summary('2026-03-10'), summary('2026-03-10'));
    expect([await storedDays('alice'), await ledger('alice')]).toEqual(before);
    expect(await standing(alice)).toEqual({ xp: 120, streak: 7 });
  });

  it('follows a correction down and back up', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-03-04', 7));

    await submit(alice, summary('2026-03-07', 100));
    expect(await storedDays('alice')).toContainEqual(summary('2026-03-07', 100));
    expect(await standing(alice)).toEqual({ xp: 60, streak: 3 });

    await submit(alice, summary('2026-03-07', 400));
    expect(await standing(alice)).toEqual({ xp: 120, streak: 7 });
  });

  it('treats the same date with another timezone as a correction', async () => {
    const alice = await api.signIn('alice');
    // The 6th in Kiritimati ends at 10:00 UTC, long before the 7th starts in UTC.
    await submit(
      alice,
      ...run('2026-03-04', 2),
      summary('2026-03-06', 360, 'Pacific/Kiritimati'),
      ...run('2026-03-07', 4),
    );
    expect(await standing(alice)).toEqual({ xp: 70, streak: 4 });

    await submit(alice, summary('2026-03-06', 360, 'UTC'));
    expect(await storedDays('alice')).toEqual(run('2026-03-04', 7));
    expect(await standing(alice)).toEqual({ xp: 120, streak: 7 });
  });

  it('never touches another user', async () => {
    const alice = await api.signIn('alice');
    const bob = await api.signIn('bob');
    await submit(alice, ...run('2026-03-09', 2));
    await submit(bob, summary('2026-03-10', 0));
    expect(await standing(alice)).toEqual({ xp: 20, streak: 2 });
    expect(await standing(bob)).toEqual({ xp: 0, streak: 0 });
  });
});

describe('20 submissions per UTC day', () => {
  async function useUp(client: TestClient, count: number): Promise<void> {
    await submit(client, ...Array.from({ length: count }, () => summary('2026-03-10')));
  }

  it('counts identical submissions, then answers 429 until UTC midnight', async () => {
    const alice = await api.signIn('alice');
    await useUp(alice, 20);

    const res = await alice.post(PATH, summary('2026-03-09'));
    expectError(res, 429, 'SUBMISSION_LIMIT_EXCEEDED');
    expect(res.headers.get('Retry-After')).toBe(String(12 * 3600));
    expect(await storedDays('alice')).toEqual([summary('2026-03-10')]);

    api.clock.now = Date.parse('2026-03-10T23:59:59.999Z');
    const last = await alice.post(PATH, summary('2026-03-09'));
    expectError(last, 429, 'SUBMISSION_LIMIT_EXCEEDED');
    expect(last.headers.get('Retry-After')).toBe('1');

    api.clock.now += 1;
    await submit(alice, summary('2026-03-09'));
    expect(await syncColumns('alice')).toMatchObject({
      sync_day: '2026-03-11',
      sync_count: 1,
    });
  });

  it('does not count rejected submissions and is separate per user', async () => {
    const alice = await api.signIn('alice');
    await useUp(alice, 19);
    expectError(
      await alice.post(PATH, summary('2026-03-10', 1441)),
      400,
      'INVALID_SUMMARY',
    );
    expectError(await alice.post(PATH, summary('2026-03-11')), 400, 'INVALID_SUMMARY');
    await useUp(alice, 1);
    expectError(
      await alice.post(PATH, summary('2026-03-10')),
      429,
      'SUBMISSION_LIMIT_EXCEEDED',
    );
    await submit(await api.signIn('bob'), summary('2026-03-10'));
  });

  it('cannot be exceeded by concurrent submissions', async () => {
    const alice = await api.signIn('alice');
    await useUp(alice, 18);
    const results = await Promise.all(
      run('2026-03-04', 4).map((entry) => alice.post(PATH, entry)),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 200, 429, 429]);
    expect((await syncColumns('alice'))?.sync_count).toBe(20);
    expect(await storedDays('alice')).toHaveLength(3);
  });
});

describe('concurrency and atomicity', () => {
  /** The real database, with a hook that runs just before each batch is sent. */
  function interceptBatch(beforeBatch: () => Promise<unknown>): TestApi['db'] {
    const intercepted: Pick<TestApi['db'], 'prepare' | 'batch'> = {
      prepare: (sql) => api.db.prepare(sql),
      batch: async (statements) => {
        await beforeBatch();
        return api.db.batch(statements);
      },
    };
    return intercepted as TestApi['db'];
  }

  it('keeps every day when different days arrive at once', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-03-04', 2));
    const results = await Promise.all(
      run('2026-03-06', 5).map((entry) => alice.post(PATH, entry)),
    );
    expect(results.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
    expect(await storedDays('alice')).toEqual(run('2026-03-04', 7));
    expect(await ledger('alice')).toEqual(recompute(run('2026-03-04', 7)).ledger);
    expect(await syncColumns('alice')).toMatchObject({ sync_version: 7, sync_count: 7 });
    expect(await standing(alice)).toEqual({ xp: 120, streak: 7 });
  });

  it('starts over from fresh data when another submission commits first', async () => {
    await api.signIn('alice');
    const id = await userId('alice');
    let attempts = 0;
    const db = interceptBatch(async () => {
      attempts += 1;
      if (attempts === 1) {
        await submitSummary(api.db, id, summary('2026-03-09'), api.clock.now);
      }
    });

    await submitSummary(db, id, summary('2026-03-10'), api.clock.now);

    expect(attempts).toBe(2);
    expect(await storedDays('alice')).toEqual(run('2026-03-09', 2));
    expect(await ledger('alice')).toEqual(recompute(run('2026-03-09', 2)).ledger);
    expect(await syncColumns('alice')).toMatchObject({
      sync_version: 2,
      sync_count: 2,
      streak_length: 2,
    });
  });

  it('gives up after five lost races without writing anything', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, summary('2026-03-09'));
    const id = await userId('alice');
    let attempts = 0;
    const db = interceptBatch(async () => {
      attempts += 1;
      await api.rows('UPDATE users SET sync_version = sync_version + 1 WHERE id = ?', id);
    });

    await expect(
      submitSummary(db, id, summary('2026-03-10'), api.clock.now),
    ).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });

    expect(attempts).toBe(5);
    expect(await storedDays('alice')).toEqual([summary('2026-03-09')]);
    expect(await ledger('alice')).toEqual(recompute([summary('2026-03-09')]).ledger);
    expect(await syncColumns('alice')).toMatchObject({ sync_count: 1, streak_length: 1 });
  });

  it('rolls everything back when the last statement fails', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-03-08', 2));
    const snapshot = async () => [
      await storedDays('alice'),
      await ledger('alice'),
      await syncColumns('alice'),
    ];
    const before = await snapshot();

    await api.rows(
      `CREATE TRIGGER fail_ledger BEFORE INSERT ON xp_ledger WHEN NEW.day = '2026-03-10'
       BEGIN SELECT RAISE(ABORT, 'ledger write failed'); END`,
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expectError(await alice.post(PATH, summary('2026-03-10')), 500, 'INTERNAL_ERROR');
    } finally {
      log.mockRestore();
      await api.rows('DROP TRIGGER fail_ledger');
    }

    expect(await snapshot()).toEqual(before);
    await submit(alice, summary('2026-03-10'));
    expect(await standing(alice)).toEqual({ xp: 30, streak: 3 });
  });
});

describe('streak lifetime (8.4)', () => {
  it.each([
    // [timezone, last day, first instant at which the following local day is over]
    ['UTC', '2026-03-10', '2026-03-12T00:00:00.000Z'],
    ['Asia/Tokyo', '2026-03-10', '2026-03-11T15:00:00.000Z'],
    ['America/New_York', '2026-03-07', '2026-03-09T04:00:00.000Z'], // 23 h day follows
    ['America/New_York', '2026-10-31', '2026-11-02T05:00:00.000Z'], // 25 h day follows
  ])('in %s a run ending %s lapses at %s on its own', async (tz, lastDay, lapse) => {
    const lapseMs = Date.parse(lapse);
    api.clock.now = lapseMs - 1;
    const alice = await api.signIn('alice');
    await submit(alice, ...run(addDays(lastDay, -1), 2, tz));
    expect(await standing(alice)).toEqual({ xp: 20, streak: 2 });

    api.clock.now = lapseMs;
    expect(await standing(alice)).toEqual({ xp: 20, streak: 0 });
  });

  it('reports only the latest run', async () => {
    const alice = await api.signIn('alice');
    await submit(alice, ...run('2026-02-20', 5), summary('2026-03-10'));
    expect(await standing(alice)).toEqual({ xp: 60, streak: 1 });
    await submit(alice, summary('2026-03-10', 0));
    expect(await standing(alice)).toEqual({ xp: 50, streak: 0 });
  });
});

describe('timezone changes and DST (8.13)', () => {
  it.each([
    ['UTC to Tokyo overlaps', 'UTC', 'Asia/Tokyo', '2026-03-08', 2],
    ['a westward hop leaves a gap', 'Asia/Tokyo', 'America/New_York', '2026-03-08', 1],
    // Panama stays at UTC-5. New York ends March 7 at UTC-5 but March 8 at UTC-4.
    ['days touch before DST', 'America/New_York', 'America/Panama', '2026-03-07', 2],
    ['DST opens a gap', 'America/New_York', 'America/Panama', '2026-03-08', 1],
  ])('%s', async (_name, firstTz, secondTz, day, streak) => {
    const alice = await api.signIn('alice');
    const entries = [summary(day, 360, firstTz), summary(addDays(day, 1), 360, secondTz)];
    api.clock.now = Date.parse(`${addDays(day, 1)}T18:00:00.000Z`);
    await submit(alice, ...entries);
    // Overlapping local days stay two days, each with its own award.
    expect(await storedDays('alice')).toEqual(entries);
    expect(await standing(alice)).toEqual({ xp: 20, streak });
  });

  it.each([
    ['America/New_York', '2026-03-05'], // clocks forward on March 8
    ['America/New_York', '2026-10-29'], // clocks back on November 1
    ['Europe/London', '2026-03-26'], // clocks forward on March 29
  ])('a week in %s from %s is one run across the clock change', async (tz, first) => {
    api.clock.now = Date.parse(`${addDays(first, 6)}T18:00:00.000Z`);
    const alice = await api.signIn('alice');
    await submit(alice, ...run(first, 7, tz));
    expect(await standing(alice)).toEqual({ xp: 120, streak: 7 });
  });
});

/**
 * Independent oracle: hand-written UTC offsets instead of Intl, and none of the
 * shared day or streak code. New York changes its clocks on 2026-03-08.
 */
const OFFSET_HOURS: Record<string, (day: string) => number> = {
  'Etc/GMT+12': () => -12,
  'Pacific/Pago_Pago': () => -11,
  'America/New_York': (day) => (day <= '2026-03-08' ? -5 : -4),
  UTC: () => 0,
  'Asia/Kolkata': () => 5.5,
  'Asia/Tokyo': () => 9,
  'Pacific/Kiritimati': () => 14,
};

function recompute(days: readonly DailySummary[]) {
  const startOf = (dayNumber: number, tz: string): number => {
    const day = new Date(dayNumber * 86_400_000).toISOString().slice(0, 10);
    const offset = OFFSET_HOURS[tz];
    if (!offset) throw new Error(`no offset for ${tz}`);
    return dayNumber * 24 - offset(day);
  };
  const rows: LedgerRow[] = [];
  let length = 0;
  let endOfPrevious = -Infinity;
  let previousDay = -Infinity;
  let expires = 0;
  for (const { day, tz } of days
    .filter(({ minutes }) => minutes >= 360)
    .sort((a, b) => a.day.localeCompare(b.day))) {
    const dayNumber = Date.parse(day) / 86_400_000;
    const continues =
      dayNumber === previousDay + 1 && startOf(dayNumber, tz) <= endOfPrevious;
    length = continues ? length + 1 : 1;
    previousDay = dayNumber;
    endOfPrevious = startOf(dayNumber + 1, tz);
    expires = startOf(dayNumber + 2, tz) * 3_600_000;
    rows.push({ day, kind: 'qualifying_day', xp: 10 });
    if (length % 7 === 0) rows.push({ day, kind: 'streak_bonus', xp: 50 });
  }
  return { ledger: rows, streak_length: length, streak_expires_at: expires };
}

it('never joins two runs across a missing date, however far apart the zones', async () => {
  const alice = await api.signIn('alice');
  const middle = summary('2026-02-04', 360, 'Etc/GMT+12');
  await submit(
    alice,
    ...run('2026-02-01', 3, 'Pacific/Pago_Pago'),
    middle,
    ...run('2026-02-05', 4, 'Pacific/Kiritimati'),
  );
  const before = await standing(alice);
  await submit(alice, { ...middle, minutes: 0 });
  expect((await standing(alice)).xp).toBe(before.xp - 10);
});

it('answers 401 when the account disappears while its submission is running', async () => {
  const alice = await api.signIn('alice');
  const id = await userId('alice');
  // The foreign key fires only if the user row vanishes between the read and the batch.
  const db = new Proxy(api.db, {
    get(target, key) {
      if (key === 'batch') {
        return async (statements: Parameters<typeof target.batch>[0]) => {
          await api.rows('DELETE FROM users WHERE id = ?', id);
          return target.batch(statements);
        };
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  await expect(
    submitSummary(db, id, summary('2026-03-10'), api.clock.now),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  expect(await api.rows('SELECT * FROM daily_summaries')).toEqual([]);
  expect((await alice.get('/v1/auth/me')).status).toBe(401);
});

describe('Property 11: sync idempotence and correction safety', () => {
  const WINDOW = run('2026-02-22', 16).map(({ day }) => day);
  const minutes = fc.oneof(
    { weight: 12, arbitrary: fc.integer({ min: 360, max: 1440 }) },
    { weight: 1, arbitrary: fc.integer({ min: 0, max: 359 }) },
  );
  const historyIn = (zones: string[]) =>
    fc
      .record({
        home: fc.constantFrom(...zones),
        days: fc.array(
          fc.record({
            minutes,
            zone: fc.oneof(
              { weight: 9, arbitrary: fc.constant(null) },
              { weight: 1, arbitrary: fc.constantFrom(...zones) },
            ),
          }),
          { minLength: WINDOW.length, maxLength: WINDOW.length },
        ),
      })
      .map(({ home, days }) =>
        days.map((entry, i) =>
          summary(WINDOW[i] ?? '', entry.minutes, entry.zone ?? home),
        ),
      );

  let users = 0;
  /** A new user whose summaries are already stored (the ledger is not built yet). */
  async function userWith(history: readonly DailySummary[]) {
    const name = `p11_${++users}`;
    const client = await api.signIn(name);
    await api.rows(
      `INSERT INTO daily_summaries (id, user_id, day, tz, minutes)
       SELECT lower(hex(randomblob(16))), ?, value ->> 'day', value ->> 'tz',
              value ->> 'minutes'
       FROM json_each(?)`,
      await userId(name),
      JSON.stringify(history),
    );
    return { name, client };
  }

  it('leaves exactly the state an independent recompute gives, after every step', async () => {
    const zones = Object.keys(OFFSET_HOURS);
    let bonusesSeen = 0;
    await fc.assert(
      fc.asyncProperty(
        historyIn(zones),
        fc.array(
          fc.record({
            day: fc.constantFrom(...WINDOW),
            tz: fc.constantFrom(...zones),
            minutes,
            times: fc.integer({ min: 1, max: 2 }),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        async (history, steps) => {
          const { name, client } = await userWith(history);
          const model = new Map(history.map((entry) => [entry.day, entry]));
          for (const { times, ...entry } of steps) {
            model.set(entry.day, entry);
            for (let i = 0; i < times; i++) await submit(client, entry);

            const days = [...model.values()];
            const { ledger: expected, ...streak } = recompute(days);
            const actual = await ledger(name);
            expect(actual).toEqual(expected);
            expect(new Set(actual.map(({ day, kind }) => `${day} ${kind}`)).size).toBe(
              actual.length,
            );
            expect(await syncColumns(name)).toMatchObject(streak);
            // Leaderboards show the stored total.
            expect((await standing(client)).xp).toBe(
              expected.reduce((sum, { xp }) => sum + xp, 0),
            );
            expect(await storedDays(name)).toEqual(days);
            bonusesSeen += actual.length - new Set(actual.map(({ day }) => day)).size;
          }
        },
      ),
      { numRuns: 100 },
    );
    expect(bonusesSeen).toBeGreaterThan(100);
  }, 60_000);

  it('never raises XP when a day is corrected downward', async () => {
    const zones = Object.keys(OFFSET_HOURS);
    let drops = 0;
    await fc.assert(
      fc.asyncProperty(
        historyIn(zones),
        fc.nat({ max: WINDOW.length - 1 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        async (history, index, factor) => {
          const { client } = await userWith(history);
          const original = history[index] ?? summary('');
          await submit(client, original);
          const before = await standing(client);
          await submit(client, {
            ...original,
            minutes: Math.floor(original.minutes * factor),
          });
          const after = await standing(client);
          expect(after.xp).toBeLessThanOrEqual(before.xp);
          if (after.xp < before.xp) drops += 1;
        },
      ),
      { numRuns: 100 },
    );
    expect(drops).toBeGreaterThan(20);
  }, 60_000);
});
