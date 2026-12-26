/**
 * The web app's background sync against the real API and a real local D1
 * (Requirements 8.6, 8.8-8.10, 12.8, 14.3, 15.4). Only the network between them, the
 * clock and the timers are simulated.
 */
import type { Account, AccountResponse } from '@studyquest/shared';
import { Dexie } from 'dexie';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ApiClient } from '../../apps/web/src/lib/api/client';
import { createCloudApi } from '../../apps/web/src/lib/api/cloudApi';
import { createSubmissionLog } from '../../apps/web/src/lib/api/submissionLog';
import {
  EDIT_DEBOUNCE_MS,
  SyncEngine,
  watchSessions,
  type SyncState,
} from '../../apps/web/src/lib/api/sync';
import { runWithLease } from '../../apps/web/src/lib/api/syncLock';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import {
  addSession,
  removeSession,
  updateSession,
} from '../../apps/web/src/lib/db/index';
import {
  deleteEverythingLocal,
  deleteLocalData,
} from '../../apps/web/src/features/settings/deleteLocalData';
import { makeSession, shiftDay } from '../unit/helpers/history';
import { expectedPasswordKey } from '../unit/helpers/passwordKey';
import {
  START_TIME,
  startTestApi,
  TEST_PASSWORD_KEY,
  type TestApi,
  type TestClient,
} from './helpers/testApi';
import { createTestDb, fakeOptions } from './helpers/testDb';

const TODAY = '2026-03-10';
const MIDNIGHT = Date.parse('2026-03-11T00:00:00Z');
const MINUTE = 60_000;

let api: TestApi;
let db: StudyQuestDatabase;
let device: Device;
let stops: (() => void)[];

beforeAll(async () => {
  api = await startTestApi();
});
afterAll(() => api.stop());

beforeEach(async () => {
  await api.reset();
  // The local database stamps deliveries with Date, everything else gets the clock.
  vi.useFakeTimers({ toFake: ['Date'], now: START_TIME });
  db = createTestDb();
  stops = [];
  device = createDevice(await api.signIn('alice'));
});
afterEach(async () => {
  stops.forEach((stop) => stop());
  vi.useRealTimers();
  await db.delete();
});

function setClock(ms: number) {
  api.clock.now = ms;
  vi.setSystemTime(ms);
}

class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

type Fault = 'none' | 'offline' | 'lost-answer' | 'broken';

interface Wire {
  method: string;
  path: string;
  headers: string[];
  body: string | undefined;
  status: number | null;
}

/** One browser: a cookie jar behind a network that can fail, and its sync engine. */
function createDevice(browser: TestClient) {
  const wire: Wire[] = [];
  const storage = new MemoryStorage();
  const states: SyncState[] = [];
  const otherAccounts: Account[] = [];
  let timer: { at: number; callback: () => void } | null = null;
  let running = 0;

  const self = {
    browser,
    wire,
    storage,
    otherAccounts,
    fault: 'none' as Fault,
    online: true,
    /** Runs right before a summary reaches the API. */
    beforeSummary: undefined as (() => Promise<void>) | undefined,

    async fetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
      const path = String(input).replace('https://api.test', '');
      const entry: Wire = {
        method: init.method ?? 'GET',
        path,
        headers: Object.keys(init.headers ?? {}),
        body: init.body as string | undefined,
        status: null,
      };
      wire.push(entry);
      if (self.fault === 'offline') throw new TypeError('Failed to fetch');
      if (self.fault === 'broken') return new Response('<h1>502</h1>', { status: 502 });
      if (path === '/v1/sync/summary') await self.beforeSummary?.();
      const res = await self.browser.request(entry.method, path, {
        csrf: false,
        headers: init.headers as Record<string, string>,
        body: entry.body,
      });
      entry.status = res.status;
      if (self.fault === 'lost-answer') throw new TypeError('Failed to fetch');
      return new Response(res.status === 204 ? null : JSON.stringify(res.body), {
        status: res.status,
        headers: res.headers,
      });
    },

    /** The summaries put on the wire, as [day, minutes]. */
    sent: () => self.summaries().map(({ day, minutes }) => [day, minutes]),
    summaries: () =>
      wire
        .filter(({ path }) => path === '/v1/sync/summary')
        .map(({ body }) => JSON.parse(body ?? '') as { day: string; minutes: number }),
    state: () => states[states.length - 1],
    timerAt: () => timer?.at ?? null,

    async start(): Promise<SyncEngine> {
      const client = new ApiClient({ baseUrl: 'https://api.test', fetch: self.fetch });
      const cloud = createCloudApi(client, async () => TEST_PASSWORD_KEY);
      const me = await self.browser.get<AccountResponse>('/v1/auth/me');
      const engine = new SyncEngine({
        db,
        accountId: me.body.user.id,
        api: cloud,
        log: createSubmissionLog(() => storage),
        exclusive: async (task) => {
          running += 1;
          await task();
          running -= 1;
          return true;
        },
        isOnline: () => self.online,
        onState: (state) => states.push(state),
        onOtherAccount: (account) => otherAccounts.push(account),
        now: () => api.clock.now,
        random: () => 1,
        setTimer: (callback, delayMs) => {
          const scheduled = { at: api.clock.now + delayMs, callback };
          timer = scheduled;
          return () => {
            if (timer === scheduled) timer = null;
          };
        },
      });
      stops.push(() => engine.stop());
      client.onUnauthenticated = () => engine.stop();
      return engine;
    },

    /** Runs every timer that is due now, and waits for the work it starts. */
    async settle() {
      while (timer && timer.at <= api.clock.now) {
        const { callback } = timer;
        timer = null;
        callback();
        await vi.waitFor(() => expect(running).toBe(0), { timeout: 10_000, interval: 1 });
        await new Promise((resolve) => setImmediate(resolve));
      }
    },

    /** Lets time pass, running timers when they come up. */
    async advance(ms: number) {
      const end = api.clock.now + ms;
      while (timer && timer.at <= end) {
        setClock(Math.max(timer.at, api.clock.now));
        await self.settle();
      }
      setClock(end);
    },
  };
  return self;
}
type Device = ReturnType<typeof createDevice>;

function study(day: string, minutes: number, id = day) {
  return db.sessions.put(
    makeSession({ id, startedAtUtc: `${day}T00:00:00.000Z`, durationMin: minutes }),
  );
}

async function studyDaysBefore(count: number, minutes = 60) {
  for (let i = 1; i <= count; i++) await study(shiftDay(TODAY, -i), minutes);
}

const stored = () =>
  api.rows<{ username: string; day: string; tz: string; minutes: number }>(
    `SELECT u.username, s.day, s.tz, s.minutes
     FROM daily_summaries s JOIN users u ON u.id = s.user_id
     ORDER BY u.username, s.day`,
  );
const totalXp = async () =>
  (await api.rows<{ xp: number }>('SELECT SUM(xp) AS xp FROM xp_ledger'))[0]?.xp;

// ─── The client and the API agree ────────────────────────────────────────────

it('reaches every route the web app uses', async () => {
  device.browser = api.client();
  const cloud = createCloudApi(
    new ApiClient({ baseUrl: 'https://api.test', fetch: device.fetch }),
    async (username, password) => expectedPasswordKey(username, password),
  );
  await api.signIn('bob', 'Bob');

  const carol = { username: 'carol', displayName: 'Carol', password: 'long enough pw' };
  const { user } = await cloud.register(carol);
  expect(await cloud.me()).toEqual({ user });
  await cloud.logout();
  await expect(cloud.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  await expect(cloud.login({ ...carol, password: 'x' })).rejects.toMatchObject({
    code: 'INVALID_CREDENTIALS',
  });
  expect(await cloud.login(carol)).toEqual({ user });
  expect((await cloud.updateAccount({ displayName: 'C' })).user.displayName).toBe('C');

  const bob = { username: 'bob', displayName: 'Bob' };
  expect(await cloud.searchUser('bob')).toEqual({ users: [bob] });
  expect(await cloud.sendFriendRequest('bob')).toEqual({ status: 'pending', user: bob });
  expect(await cloud.friendRequests()).toEqual({ incoming: [], outgoing: [bob] });
  await cloud.removeFriendRequest('bob');
  await expect(cloud.acceptFriendRequest('bob')).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
  await expect(cloud.removeFriend('bob')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(await cloud.friends()).toEqual({ friends: [] });

  const { group } = await cloud.createGroup('Physics');
  expect(await cloud.groups()).toEqual({ groups: [group] });
  expect((await cloud.joinGroup(group.joinCode ?? '')).group).toEqual(group);
  await expect(cloud.joinGroup('WRONGCODE2')).rejects.toMatchObject({
    code: 'INVALID_JOIN_CODE',
  });
  expect((await cloud.rotateJoinCode(group.id)).group.joinCode).not.toBe(group.joinCode);
  await expect(cloud.removeGroupMember(group.id, 'carol')).rejects.toMatchObject({
    code: 'CONFLICT',
  });

  const own = {
    username: 'carol',
    displayName: 'C',
    xp: 0,
    currentStreak: 0,
    monthMinutes: 0,
  };
  expect(await cloud.friendsLeaderboard()).toEqual({
    entries: [{ rank: 1, ...own }],
    month: expect.stringMatching(/^\d{4}-\d{2}$/),
    selfReported: true,
  });
  expect((await cloud.groupLeaderboard(group.id)).entries).toEqual([{ rank: 1, ...own }]);
  // alice, bob, carol: the second page of one starts with bob.
  expect((await cloud.globalLeaderboard(1, 1)).entries).toMatchObject([
    { rank: 2, username: 'bob' },
  ]);

  await cloud.deleteGroup(group.id);
  await expect(cloud.group(group.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await cloud.deleteAccount();
  await expect(cloud.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
});

// ─── What leaves the device ──────────────────────────────────────────────────

it('sends exactly day, tz and minutes, whatever the sessions contain (8.6, 14.3)', async () => {
  await db.sessions.put(
    makeSession({
      id: 'secret-id',
      startedAtUtc: `${TODAY}T08:00:00.000Z`,
      durationMin: 75,
      tz: 'Europe/Berlin',
      note: 'secret note',
      subjectId: 'secret-subject',
      subjectNameSnapshot: 'secret subject',
      topicNameSnapshot: 'secret topic',
    }),
  );
  (await device.start()).request();
  await device.settle();

  const bodies = device.wire.filter(({ body }) => body !== undefined);
  expect(bodies.map(({ path }) => path)).toEqual(['/v1/sync/summary']);
  expect(bodies[0]?.body).toBe(
    JSON.stringify({ day: TODAY, tz: 'Europe/Berlin', minutes: 75 }),
  );
  expect(bodies[0]?.headers.sort()).toEqual(['Content-Type', 'X-CSRF-Token']);
  expect(JSON.stringify(device.wire)).not.toContain('secret');
  expect(await stored()).toEqual([
    { username: 'alice', day: TODAY, tz: 'Europe/Berlin', minutes: 75 },
  ]);
  expect(device.state()).toMatchObject({ phase: 'synced', pending: 0, deliveries: 1 });
});

it('sends nothing at all when there is nothing new', async () => {
  const engine = await device.start();
  engine.request();
  await device.settle();
  expect(device.wire).toEqual([]);
  expect(device.state()).toMatchObject({ phase: 'synced', pending: 0 });
});

// ─── Corrections ─────────────────────────────────────────────────────────────

it('follows corrections up, down and to nothing without double XP (8.8, 8.9)', async () => {
  const engine = await device.start();
  for (const minutes of [360, 400, 30, 360]) {
    await study(TODAY, minutes);
    engine.request();
    await device.settle();
    expect(await stored()).toMatchObject([{ day: TODAY, minutes }]);
    expect((await totalXp()) ?? 0).toBe(minutes >= 360 ? 10 : 0);
  }
  await db.sessions.clear();
  engine.request();
  await device.settle();
  expect(await stored()).toMatchObject([{ day: TODAY, minutes: 0 }]);
  expect(await totalXp()).toBeNull();
});

it('sends a correction made while the old total was on its way', async () => {
  const engine = await device.start();
  await study(TODAY, 60);
  device.beforeSummary = async () => {
    device.beforeSummary = undefined;
    await study(TODAY, 90);
    engine.request(EDIT_DEBOUNCE_MS);
  };
  engine.request();
  await device.settle();
  expect(device.sent()).toEqual([[TODAY, 60]]);

  await device.advance(EDIT_DEBOUNCE_MS);
  expect(device.sent()).toEqual([
    [TODAY, 60],
    [TODAY, 90],
  ]);
  expect(await stored()).toMatchObject([{ minutes: 90 }]);
  expect(device.state()).toMatchObject({ phase: 'synced' });
});

it('notices added, edited and deleted sessions and sends quick edits once', async () => {
  // liveQuery does nothing where no global IndexedDB exists.
  Dexie.dependencies.indexedDB = fakeOptions.indexedDB as IDBFactory;
  const engine = await device.start();
  stops.push(watchSessions(db, () => engine.request(EDIT_DEBOUNCE_MS)));
  const seen = async () => {
    await vi.waitFor(() => expect(device.timerAt()).not.toBeNull());
    // Lets notifications that are still under way arrive.
    await new Promise((resolve) => setTimeout(resolve, 30));
  };
  await seen();
  await device.advance(EDIT_DEBOUNCE_MS);

  const session = await addSession(db, {
    startedAtUtc: `${TODAY}T01:00:00.000Z`,
    durationMin: 10,
    tz: 'UTC',
    source: 'manual',
  });
  await seen();
  await device.advance(EDIT_DEBOUNCE_MS - 1);
  await updateSession(db, session.id, { durationMin: 20 });
  await seen();
  await device.advance(EDIT_DEBOUNCE_MS - 1);
  await updateSession(db, session.id, { durationMin: 30 });
  await seen();
  expect(device.sent()).toEqual([]);
  await device.advance(EDIT_DEBOUNCE_MS);
  expect(device.sent()).toEqual([[TODAY, 30]]);

  await removeSession(db, session.id);
  await seen();
  await device.advance(EDIT_DEBOUNCE_MS);
  expect(device.sent()).toEqual([
    [TODAY, 30],
    [TODAY, 0],
  ]);
});

// ─── Failures ────────────────────────────────────────────────────────────────

it('sends a day again after a lost answer, leaving one row and one award (15.4)', async () => {
  await study(TODAY, 360);
  const engine = await device.start();
  // The account check has to get through for the summary to be sent at all.
  device.beforeSummary = async () => {
    device.fault = 'lost-answer';
  };
  engine.request();
  await device.settle();
  expect(device.state()).toMatchObject({
    phase: 'retrying',
    pending: 1,
    resumeAt: START_TIME + 5000,
  });
  expect(await stored()).toHaveLength(1);

  device.fault = 'none';
  device.beforeSummary = undefined;
  await device.advance(5000);
  expect(device.sent()).toEqual([
    [TODAY, 360],
    [TODAY, 360],
  ]);
  expect(await stored()).toHaveLength(1);
  expect(await totalXp()).toBe(10);
  expect(device.state()).toMatchObject({ phase: 'synced', pending: 0 });
});

it.each(['offline', 'broken'] as const)(
  'backs off while the API is %s and starts afresh on reconnect',
  async (fault) => {
    await study(TODAY, 60);
    device.fault = fault;
    const engine = await device.start();
    engine.request();
    await device.settle();
    await device.advance(5000 + 10_000 + 20_000);
    // The first try and one after each wait; no summary leaves before the check works.
    expect(device.wire.map(({ path }) => path)).toEqual(Array(4).fill('/v1/auth/me'));
    expect(device.timerAt()).toBe(api.clock.now + 40_000);

    // An edit must not get around the backoff.
    engine.request(EDIT_DEBOUNCE_MS);
    expect(device.timerAt()).toBe(api.clock.now + 40_000);

    device.fault = 'none';
    engine.retryNow();
    await device.settle();
    expect(device.sent()).toEqual([[TODAY, 60]]);
    expect(device.state()).toMatchObject({ phase: 'synced' });
  },
);

it('waits for the connection instead of trying without one', async () => {
  await study(TODAY, 60);
  device.online = false;
  const engine = await device.start();
  engine.request();
  await device.settle();
  expect(device.wire).toEqual([]);
  expect(device.timerAt()).toBeNull();
  expect(device.state()).toMatchObject({ phase: 'offline', pending: 1 });

  device.online = true;
  engine.retryNow();
  await device.settle();
  expect(device.sent()).toEqual([[TODAY, 60]]);
});

it('honours Retry-After, also after a reconnect', async () => {
  await study(TODAY, 60);
  api.limits.RL_SYNC.mode = 'deny';
  const engine = await device.start();
  engine.request();
  await device.settle();
  expect(device.state()).toMatchObject({
    phase: 'retrying',
    resumeAt: START_TIME + 60_000,
  });
  engine.retryNow();
  expect(device.timerAt()).toBe(START_TIME + 60_000);

  api.limits.RL_SYNC.mode = 'allow';
  await device.advance(60_000);
  expect(await stored()).toHaveLength(1);
});

it('stops for good when the session has ended', async () => {
  await study(TODAY, 60);
  await api.rows('DELETE FROM auth_sessions');
  // start() asks who is signed in, so this engine still believes in its account.
  const alive = await api.signIn('carol');
  const dead = device.browser;
  device.browser = alive;
  const engine = await device.start();
  device.browser = dead;

  engine.request();
  await device.settle();
  expect(device.wire).toMatchObject([{ path: '/v1/auth/me', status: 401 }]);
  engine.request();
  engine.retryNow();
  await device.advance(60 * MINUTE);
  expect(device.wire).toHaveLength(1);
  expect(await db.syncQueue.toArray()).toMatchObject([{ status: 'pending' }]);
});

it('skips a day the API refuses and sends the others', async () => {
  // Our clock is a day ahead, so "today" has not begun for the API.
  await study(TODAY, 60);
  await study(shiftDay(TODAY, -1), 50);
  api.clock.now = START_TIME - 24 * 60 * MINUTE;
  const engine = await device.start();
  const serverClock = api.clock.now;
  device.beforeSummary = async () => {
    api.clock.now = serverClock;
  };
  api.clock.now = START_TIME;
  engine.request();
  await device.settle();
  // From here on the API's clock stays behind; the engine sees the same clock, which
  // does not matter for days that are over.
  expect(device.sent()).toEqual([
    [TODAY, 60],
    [shiftDay(TODAY, -1), 50],
  ]);
  expect(await stored()).toMatchObject([{ day: shiftDay(TODAY, -1) }]);
  expect(device.state()).toMatchObject({ phase: 'synced', pending: 0, rejected: 1 });

  // Left alone until it changes.
  device.beforeSummary = undefined;
  setClock(START_TIME);
  engine.request();
  await device.settle();
  expect(device.sent()).toHaveLength(2);
  await study(TODAY, 61);
  engine.request();
  await device.settle();
  expect(device.sent()).toHaveLength(3);
  expect(device.state()).toMatchObject({ phase: 'synced', rejected: 0 });
});

// ─── The daily limit ─────────────────────────────────────────────────────────

it('sends a long history newest first, 12 days per UTC day, next to today', async () => {
  await studyDaysBefore(30);
  await study(TODAY, 60);
  const engine = await device.start();
  engine.request();
  await device.settle();
  expect(device.sent().map(([day]) => day)).toEqual(
    Array.from({ length: 13 }, (_, i) => shiftDay(TODAY, -i)),
  );
  expect(device.state()).toMatchObject({
    phase: 'waiting',
    pending: 18,
    resumeAt: MIDNIGHT,
  });

  // Today can still change, at a slower pace, and a reload does not reset the count.
  engine.stop();
  const reloaded = await device.start();
  await study(TODAY, 70);
  reloaded.request();
  await device.settle();
  expect(device.sent()).toHaveLength(13);
  expect(device.timerAt()).toBe(START_TIME + 30 * MINUTE);
  await device.advance(30 * MINUTE);
  expect(device.sent()).toHaveLength(14);
  expect(device.sent().at(-1)).toEqual([TODAY, 70]);

  await device.advance(MIDNIGHT - api.clock.now);
  expect(device.sent()).toHaveLength(14 + 12);
  expect(await stored()).toHaveLength(13 + 12);
  expect(device.wire.filter(({ status }) => status === 429)).toEqual([]);
});

it('still knows how much was sent when the log is gone', async () => {
  await studyDaysBefore(20);
  (await device.start()).request();
  await device.settle();
  expect(device.sent()).toHaveLength(12);
  device.storage.items.clear();
  const reloaded = await device.start();
  reloaded.request();
  await device.settle();
  expect(device.sent()).toHaveLength(12);
});

it('never reaches the limit, however often today changes', async () => {
  const engine = await device.start();
  await studyDaysBefore(12);
  for (let minutes = 1; minutes <= 60; minutes++) {
    await study(TODAY, minutes);
    engine.request();
    await device.settle();
    await device.advance(11 * MINUTE);
  }
  await device.advance(MIDNIGHT - api.clock.now);
  expect(device.wire.filter(({ status }) => status === 429)).toEqual([]);
  expect((await stored()).at(-1)).toMatchObject({ day: TODAY, minutes: 60 });
});

it('pauses until UTC midnight when other devices used up the limit', async () => {
  await api.rows(`UPDATE users SET sync_day = ?, sync_count = 20`, TODAY);
  await study(TODAY, 60);
  const engine = await device.start();
  engine.request();
  await device.settle();
  expect(device.state()).toMatchObject({ phase: 'limited', resumeAt: MIDNIGHT });
  expect(device.sent()).toHaveLength(1);

  // Neither edits, nor a reconnect, nor a reload may try again before that.
  await study(TODAY, 65);
  engine.request();
  engine.retryNow();
  await device.advance(60 * MINUTE);
  engine.stop();
  (await device.start()).request();
  await device.settle();
  expect(device.sent()).toHaveLength(1);
  expect(device.state()).toMatchObject({ phase: 'limited', pending: 1 });

  await device.advance(MIDNIGHT - api.clock.now);
  expect(await stored()).toMatchObject([{ day: TODAY, minutes: 65 }]);
  expect(device.state()).toMatchObject({ phase: 'synced' });
});

// ─── Accounts ────────────────────────────────────────────────────────────────

it('sends everything again for another account, and not to the first one', async () => {
  await studyDaysBefore(2);
  const first = await device.start();
  first.request();
  await device.settle();
  first.stop();

  device.browser = await api.signIn('bob');
  (await device.start()).request();
  await device.settle();
  expect((await stored()).map(({ username, day }) => [username, day])).toEqual([
    ['alice', '2026-03-08'],
    ['alice', '2026-03-09'],
    ['bob', '2026-03-08'],
    ['bob', '2026-03-09'],
  ]);
  expect(device.sent()).toHaveLength(4);
});

it('sends nothing when another tab has switched the account', async () => {
  await study(TODAY, 60);
  const engine = await device.start();
  device.browser = await api.signIn('bob');
  engine.request();
  await device.settle();
  expect(device.sent()).toEqual([]);
  expect(device.otherAccounts).toMatchObject([{ username: 'bob' }]);
  expect(await stored()).toEqual([]);
});

it('stops between two days when signed out', async () => {
  await studyDaysBefore(5);
  const engine = await device.start();
  device.beforeSummary = async () => engine.stop();
  engine.request();
  await device.settle();
  expect(device.sent()).toHaveLength(1);
  // The day that was already on its way is still recorded as delivered.
  expect(
    (await db.syncQueue.toArray()).filter(({ status }) => status === 'synced'),
  ).toHaveLength(1);
});

// ─── The lock for browsers without Web Locks ─────────────────────────────────

it('lets one tab in at a time and frees the lease afterwards', async () => {
  const storage = new MemoryStorage();
  let inside = 0;
  let most = 0;
  const enter = () =>
    runWithLease(
      () => storage,
      async () => {
        most = Math.max(most, ++inside);
        await new Promise((resolve) => setTimeout(resolve, 20));
        inside -= 1;
      },
    );
  expect((await Promise.all([enter(), enter(), enter()])).filter(Boolean)).toHaveLength(
    1,
  );
  expect(most).toBe(1);
  await expect(
    runWithLease(
      () => storage,
      () => Promise.reject(new Error('x')),
    ),
  ).rejects.toThrow('x');
  expect(await enter()).toBe(true);
});

it('takes over the lease of a tab that crashed', async () => {
  const storage = new MemoryStorage();
  void runWithLease(
    () => storage,
    () => new Promise(() => undefined),
  );
  await vi.waitFor(() => expect(storage.items.size).toBe(1));
  const task = vi.fn(async () => undefined);
  expect(await runWithLease(() => storage, task)).toBe(false);
  setClock(START_TIME + 61_000);
  expect(await runWithLease(() => storage, task)).toBe(true);
  expect(task).toHaveBeenCalledTimes(1);
});

const purges = {
  'the sessions are deleted': () =>
    deleteLocalData(db, { sessions: true, subjects: false, exams: false }),
  'everything is deleted': () => deleteEverythingLocal(db),
};
for (const [what, purge] of Object.entries(purges)) {
  it(`keeps the online score when ${what} during a delivery (11.4)`, async () => {
    const day = shiftDay(TODAY, -1);
    await study(day, 400);
    device.beforeSummary = async () => {
      device.beforeSummary = undefined;
      await purge();
    };
    const engine = await device.start();
    engine.request();
    await device.settle();
    engine.request();
    await device.settle();
    expect(device.sent()).toEqual([[day, 400]]);
    expect(await totalXp()).toBe(10);
  });
}
