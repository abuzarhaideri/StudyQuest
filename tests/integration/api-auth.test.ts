/**
 * Accounts, login sessions and profiles, exercised over HTTP against local D1
 * (Requirements 1.1-1.8, 1.10, 14.5, 14.6).
 */
import { createHash } from 'node:crypto';
import type { AccountResponse, UserSearchResponse } from '@studyquest/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  expectError,
  START_TIME,
  startTestApi,
  TEST_PASSWORD_KEY,
  type TestApi,
} from './helpers/testApi.ts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
}, 30_000);
beforeEach(() => api.reset());
afterAll(() => api.stop());

const ALICE = {
  username: 'alice',
  displayName: 'Alice A',
  passwordKey: TEST_PASSWORD_KEY,
};
const WRONG_KEY = 'w'.repeat(42) + 'A';
const LOGIN = { username: 'alice', passwordKey: TEST_PASSWORD_KEY };

interface SessionRow {
  token_hash: string;
  expires_at: string;
}
const sessions = () =>
  api.rows<SessionRow>('SELECT token_hash, expires_at FROM auth_sessions');

function sessionCookie(setCookies: string[]): string {
  const cookies = setCookies.filter((cookie) => cookie.startsWith('sq_session='));
  expect(cookies).toHaveLength(1);
  return cookies[0] ?? '';
}

function headerList(headers: Headers): string[] {
  const list: string[] = [];
  headers.forEach((value, name) => list.push(`${name}: ${value}`));
  return list;
}

describe('POST /v1/auth/register', () => {
  it('creates the account and signs in', async () => {
    const client = api.client();
    const res = await client.post<AccountResponse>('/v1/auth/register', ALICE);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: { id: expect.any(String), username: 'alice', displayName: 'Alice A' },
    });
    const me = await client.get('/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual(res.body);
  });

  it('stores a salted keyed hash and never the key itself', async () => {
    await api.register('alice');
    await api.register('bobby');
    const rows = await api.rows<{ password_hash: string }>('SELECT * FROM users');
    expect(JSON.stringify(rows)).not.toContain(TEST_PASSWORD_KEY);
    for (const row of rows) {
      expect(row.password_hash).toMatch(/^v1\$[\w-]{22}\$[\w-]{43}$/);
    }
    expect(rows[0]?.password_hash).not.toBe(rows[1]?.password_hash);
  });

  it('refuses a taken username, whatever its case, and creates nothing', async () => {
    await api.register('alice');
    const client = api.client();
    const res = await client.post('/v1/auth/register', { ...ALICE, username: ' ALICE ' });
    const error = expectError(res, 409, 'USERNAME_TAKEN');
    expect(Object.keys(error.fields ?? {})).toEqual(['username']);
    expect(client.cookies.has('sq_session')).toBe(false);
    expect(await api.rows('SELECT id FROM users')).toHaveLength(1);
    expect(await sessions()).toHaveLength(1);
  });

  it('lets exactly one of several simultaneous registrations win', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => api.client().post('/v1/auth/register', ALICE)),
    );
    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409, 409]);
    for (const res of results.filter(({ status }) => status === 409)) {
      expectError(res, 409, 'USERNAME_TAKEN');
    }
    expect(await api.rows('SELECT id FROM users')).toHaveLength(1);
    expect(await sessions()).toHaveLength(1);
  });

  it('reports every invalid field', async () => {
    const res = await api.client().post('/v1/auth/register', {
      username: 'a!',
      displayName: ' ',
      passwordKey: 'short',
    });
    const { fields } = expectError(res, 400, 'VALIDATION_ERROR');
    expect(fields).toEqual({
      username: 'Use 3-30 characters: lowercase letters, digits or underscores.',
      displayName: 'Enter a display name.',
      passwordKey: 'Not a password key.',
    });
  });
});

describe('POST /v1/auth/login', () => {
  it('signs in with the right password', async () => {
    await api.register('alice', 'Alice A');
    const client = api.client();
    const res = await client.post<AccountResponse>('/v1/auth/login', LOGIN);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ username: 'alice', displayName: 'Alice A' });
    expect((await client.get('/v1/auth/me')).body).toEqual(res.body);
  });

  it('answers an unknown user and a wrong password identically', async () => {
    await api.register('alice');
    const wrong = await api
      .client()
      .post('/v1/auth/login', { ...LOGIN, passwordKey: WRONG_KEY });
    const unknown = await api
      .client()
      .post('/v1/auth/login', { ...LOGIN, username: 'nobody' });
    expectError(wrong, 401, 'INVALID_CREDENTIALS');
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body).toEqual(wrong.body);
    expect(headerList(unknown.headers)).toEqual(headerList(wrong.headers));
    expect(unknown.setCookies).toEqual([]);
  });

  it('needs the secret and the account a hash was made for', async () => {
    await api.register('alice');
    await api.register('bobby');
    api.vars.PASSWORD_SECRET = 'another secret';
    expectError(
      await api.client().post('/v1/auth/login', LOGIN),
      401,
      'INVALID_CREDENTIALS',
    );
    api.vars.PASSWORD_SECRET = 'test-password-secret';
    expect((await api.client().post('/v1/auth/login', LOGIN)).status).toBe(200);
    // Copying one account's hash to another does not give access to it.
    await api.rows(
      `UPDATE users SET password_hash =
         (SELECT password_hash FROM users WHERE username = 'bobby')
       WHERE username = 'alice'`,
    );
    expectError(
      await api.client().post('/v1/auth/login', LOGIN),
      401,
      'INVALID_CREDENTIALS',
    );
  });

  it('does not accept what the database stores as a key', async () => {
    await api.register('alice');
    const [row] = await api.rows<{ password_hash: string }>('SELECT * FROM users');
    const passwordKey = row?.password_hash.split('$')[2];
    expect(passwordKey).toHaveLength(43);
    expectError(
      await api.client().post('/v1/auth/login', { ...LOGIN, passwordKey }),
      401,
      'INVALID_CREDENTIALS',
    );
  });

  it('answers 503 without the secret, and creates nothing', async () => {
    api.vars.PASSWORD_SECRET = undefined;
    expectError(
      await api.client().post('/v1/auth/register', ALICE),
      503,
      'SERVICE_UNAVAILABLE',
    );
    expectError(
      await api.client().post('/v1/auth/login', LOGIN),
      503,
      'SERVICE_UNAVAILABLE',
    );
    expect(await api.rows('SELECT id FROM users')).toEqual([]);
  });

  it('purges expired sessions of everyone, and only those', async () => {
    await api.register('alice');
    await api.signIn('bob');
    api.clock.now += 20 * DAY;
    const carol = await api.signIn('carol');
    api.clock.now += 15 * DAY;
    expect((await api.client().post('/v1/auth/login', LOGIN)).status).toBe(200);

    expect(await sessions()).toHaveLength(2);
    expect((await carol.get('/v1/auth/me')).status).toBe(200);
  });
});

describe('session cookie', () => {
  it('stores only the SHA-256 of a 32-byte token', async () => {
    const client = await api.register('alice');
    const token = client.cookies.get('sq_session') ?? '';
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(token).toMatch(/^[\w-]{43}$/);
    const rows = await api.rows<SessionRow>('SELECT * FROM auth_sessions');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it.each([
    ['development', false],
    ['production', true],
    [undefined, true],
  ])('has the right flags when ENVIRONMENT is %s', async (environment, secure) => {
    api.vars.ENVIRONMENT = environment;
    const client = api.client();
    const registered = await client.post('/v1/auth/register', ALICE);
    const loggedIn = await client.post('/v1/auth/login', LOGIN);
    for (const { setCookies } of [registered, loggedIn]) {
      const [, ...attributes] = sessionCookie(setCookies).split('; ');
      expect(attributes.sort()).toEqual(
        [
          'HttpOnly',
          `Max-Age=${30 * 24 * 60 * 60}`,
          'Path=/',
          'SameSite=Lax',
          ...(secure ? ['Secure'] : []),
        ].sort(),
      );
    }
    const csrf = await client.get('/v1/auth/csrf');
    expect(csrf.setCookies.join().includes('Secure')).toBe(secure);
  });

  it('expires 30 days after sign-in', async () => {
    const alice = await api.signIn('alice');
    expect((await sessions())[0]?.expires_at).toBe(
      new Date(START_TIME + 30 * DAY).toISOString(),
    );
    api.clock.now = START_TIME + 30 * DAY;
    expectError(await alice.get('/v1/auth/me'), 401, 'UNAUTHENTICATED');
  });

  it('is still valid one millisecond before that', async () => {
    const alice = await api.signIn('alice');
    api.clock.now = START_TIME + 30 * DAY - 1;
    expect((await alice.get('/v1/auth/me')).status).toBe(200);
  });

  it('is renewed on use, at most once a day', async () => {
    const alice = await api.signIn('alice');
    const token = alice.cookies.get('sq_session');

    api.clock.now = START_TIME + DAY - 1;
    expect((await alice.get('/v1/auth/me')).setCookies).toEqual([]);
    expect((await sessions())[0]?.expires_at).toBe(
      new Date(START_TIME + 30 * DAY).toISOString(),
    );

    api.clock.now = START_TIME + DAY;
    const renewed = await alice.get('/v1/auth/me');
    expect(sessionCookie(renewed.setCookies)).toContain(`sq_session=${token};`);
    expect(sessionCookie(renewed.setCookies)).toContain('Max-Age=2592000');
    expect((await sessions())[0]?.expires_at).toBe(
      new Date(START_TIME + 31 * DAY).toISOString(),
    );

    api.clock.now += HOUR;
    expect((await alice.get('/v1/auth/me')).setCookies).toEqual([]);

    api.clock.now = START_TIME + 31 * DAY - 1;
    expect((await alice.get('/v1/auth/me')).status).toBe(200);
  });

  it('is refused when unknown', async () => {
    const client = api.client();
    client.cookies.set('sq_session', 'A'.repeat(43));
    expectError(await client.get('/v1/auth/me'), 401, 'UNAUTHENTICATED');
  });
});

describe('POST /v1/auth/logout', () => {
  it('invalidates this session on the server and leaves others alone', async () => {
    const laptop = await api.register('alice');
    const phone = api.client();
    await phone.post('/v1/auth/login', LOGIN);
    const stolen = laptop.cookies.get('sq_session') ?? '';

    const res = await laptop.post('/v1/auth/logout');
    expect(res.status).toBe(204);
    expect(res.body).toBeNull();
    expect(sessionCookie(res.setCookies)).toContain('Max-Age=0');
    expect(laptop.cookies.has('sq_session')).toBe(false);

    laptop.cookies.set('sq_session', stolen);
    expectError(await laptop.get('/v1/auth/me'), 401, 'UNAUTHENTICATED');
    expect((await phone.get('/v1/auth/me')).status).toBe(200);
  });

  it('is idempotent and works with an expired or absent session', async () => {
    const alice = await api.signIn('alice');
    api.clock.now += 31 * DAY;
    expect((await alice.post('/v1/auth/logout')).status).toBe(204);
    expect((await alice.post('/v1/auth/logout')).status).toBe(204);
    expect((await api.client().post('/v1/auth/logout')).status).toBe(204);
  });
});

describe('PATCH /v1/users/me', () => {
  it('changes the display name and nothing else', async () => {
    const alice = await api.signIn('alice');
    await api.signIn('bob');
    const res = await alice.patch<AccountResponse>('/v1/users/me', {
      displayName: '  Alice Prime ',
      username: 'admin',
      id: 'x',
    });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      username: 'alice',
      displayName: 'Alice Prime',
    });
    expect((await alice.get('/v1/auth/me')).body).toEqual(res.body);
    expect(
      await api.rows('SELECT username, display_name FROM users ORDER BY username'),
    ).toEqual([
      { username: 'alice', display_name: 'Alice Prime' },
      { username: 'bob', display_name: 'bob' },
    ]);
  });

  it('refuses an invalid name with a field error', async () => {
    const alice = await api.signIn('alice');
    const res = await alice.patch('/v1/users/me', { displayName: 'x'.repeat(51) });
    expect(expectError(res, 400, 'VALIDATION_ERROR').fields).toEqual({
      displayName: 'Use at most 50 characters.',
    });
  });
});

describe('GET /v1/users/search', () => {
  it('finds an exact username and exposes only public fields', async () => {
    const alice = await api.signIn('alice');
    await api.signIn('bobby', 'Bobby B');
    const res = await alice.get<UserSearchResponse>('/v1/users/search?q=Bobby');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(['users']);
    expect(res.body.users).toHaveLength(1);
    expect(Object.keys(res.body.users[0] ?? {}).sort()).toEqual([
      'displayName',
      'username',
    ]);
    expect(res.body.users[0]).toEqual({ username: 'bobby', displayName: 'Bobby B' });
  });

  it.each(['bob', 'bobb_', 'nobody'])('does not match %s partially', async (q) => {
    const alice = await api.signIn('alice');
    await api.signIn('bobby');
    expect((await alice.get(`/v1/users/search?q=${q}`)).body).toEqual({ users: [] });
  });

  it.each(['', '?q=', '?q=%25', "?q=x'%20OR%201=1"])(
    'refuses query %j',
    async (query) => {
      const alice = await api.signIn('alice');
      const res = await alice.get(`/v1/users/search${query}`);
      expect(Object.keys(expectError(res, 400, 'VALIDATION_ERROR').fields ?? {})).toEqual(
        ['q'],
      );
    },
  );
});

describe('DELETE /v1/users/me', () => {
  it('removes every cloud row of the user, owned groups included, and nothing else', async () => {
    const alice = await api.signIn('alice');
    const bob = await api.signIn('bob');
    const users = await api.rows<{ id: string; username: string }>(
      'SELECT id, username FROM users',
    );
    const idOf = (name: string) => users.find((user) => user.username === name)?.id ?? '';
    const [a, b] = [idOf('alice'), idOf('bob')];
    const [low, high] = a < b ? [a, b] : [b, a];

    await api.rows(
      `INSERT INTO groups (id, name, join_code, owner_id)
       VALUES ('owned', 'Hers', 'AAAAAAAA', ?), ('other', 'His', 'BBBBBBBB', ?)`,
      a,
      b,
    );
    await api.rows(
      `INSERT INTO group_memberships (group_id, user_id)
       VALUES ('owned', ?), ('owned', ?), ('other', ?), ('other', ?)`,
      a,
      b,
      a,
      b,
    );
    await api.rows(
      `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
       VALUES (?, ?, 'accepted', ?)`,
      low,
      high,
      b,
    );
    for (const id of [a, b]) {
      await api.rows(
        `INSERT INTO daily_summaries (id, user_id, day, tz, minutes)
         VALUES (?, ?, '2026-03-09', 'UTC', 400)`,
        `s-${id}`,
        id,
      );
      await api.rows(
        `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
         VALUES (?, ?, '2026-03-09', 'qualifying_day', 10)`,
        `x-${id}`,
        id,
      );
    }

    const token = alice.cookies.get('sq_session') ?? '';
    const res = await alice.delete('/v1/users/me');
    expect(res.status).toBe(204);
    expect(res.body).toBeNull();
    expect([...alice.cookies.keys()]).toEqual([]);

    expect(await api.rows('SELECT id FROM users')).toEqual([{ id: b }]);
    expect(await api.rows('SELECT user_id FROM auth_sessions')).toEqual([{ user_id: b }]);
    expect(await api.rows('SELECT user_id FROM daily_summaries')).toEqual([
      { user_id: b },
    ]);
    expect(await api.rows('SELECT user_id FROM xp_ledger')).toEqual([{ user_id: b }]);
    expect(await api.rows('SELECT * FROM friendships')).toEqual([]);
    expect(await api.rows('SELECT id FROM groups')).toEqual([{ id: 'other' }]);
    expect(await api.rows('SELECT group_id, user_id FROM group_memberships')).toEqual([
      { group_id: 'other', user_id: b },
    ]);

    alice.cookies.set('sq_session', token);
    expectError(await alice.get('/v1/auth/me'), 401, 'UNAUTHENTICATED');
    expectError(await alice.delete('/v1/users/me'), 401, 'UNAUTHENTICATED');
    expect((await bob.get('/v1/auth/me')).status).toBe(200);
  });

  it('frees the username and rejects the old credentials', async () => {
    const alice = await api.register('alice');
    await alice.delete('/v1/users/me');
    expectError(
      await api.client().post('/v1/auth/login', LOGIN),
      401,
      'INVALID_CREDENTIALS',
    );
    await api.register('alice');
  });
});
