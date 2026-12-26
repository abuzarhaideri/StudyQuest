/**
 * Runs the real API app against a real local D1 (workerd, in memory).
 *
 *   let api: TestApi;
 *   beforeAll(async () => { api = await startTestApi(); });   // ~1-2 s, once per file
 *   beforeEach(() => api.reset());   // empty database, default env, limiters and clock
 *   afterAll(() => api.stop());
 *
 *   const alice = await api.signIn('alice');       // new user + session, no password (fast)
 *   const bob = await api.register('bob');         // through POST /register
 *   const res = await alice.post<GroupDetailResponse>('/v1/groups', { name: 'Maths' });
 *   res.status; res.body; res.headers; res.setCookies;
 *   expectError(res, 409, 'CONFLICT');             // returns the error object
 *
 * Client (api.client() is signed out)
 *   get/post/patch/delete(path, body?)   Origin header, cookie jar and CSRF are automatic.
 *     The first write fetches a CSRF token, which costs one RL_READ call; signIn and
 *     register have already done so.
 *   request(method, path, { body?, headers?, csrf? })   csrf:false sends no token; a null
 *     header value removes a default header; a string body is sent verbatim.
 *   cookies  Map<string, string>, freely editable.   ip  sent as CF-Connecting-IP.
 *
 * Limiters: api.limits.RL_JOIN etc. start as { mode: 'allow', maxPerKey: Infinity, keys: [] }
 *   mode = 'allow' | 'deny' | 'throw' | 'missing'; maxPerKey = 5 denies the 6th call for a
 *   key; keys lists every key consulted, e.g. 'user:<id>' or 'ip:203.0.113.1'.
 *
 * Clock: api.clock.now (epoch ms, starts at START_TIME) is what the app sees. Assign it.
 * Env:   api.vars.SESSION_SECRET / ALLOWED_ORIGINS / ENVIRONMENT, undefined = not configured.
 * SQL:   api.rows<T>(sql, ...params) runs any statement directly and returns its rows.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AccountResponse, ApiErrorBody, ApiErrorCode } from '@studyquest/shared';
import { expect } from 'vitest';
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler';
import { createApp } from '../../../apps/api/src/app.ts';
import { newSession } from '../../../apps/api/src/services/authService.ts';
import type { Env } from '../../../apps/api/src/types/env.ts';

/**
 * Miniflare sends every `prepare` and `bind` through a worker thread and blocks in
 * Atomics.wait, but does not handle a wake-up left over from the previous call. That
 * happens about once per 100,000 calls and then breaks the rest of the file, so wait
 * again until the value has really changed.
 */
const atomicsWait = Atomics.wait;
Object.assign(Atomics, {
  wait(array: Int32Array, index: number, value: number, timeout?: number) {
    let outcome = atomicsWait(array, index, value, timeout);
    while (outcome === 'ok' && Atomics.load(array, index) === value) {
      outcome = atomicsWait(array, index, value, timeout);
    }
    return outcome;
  },
});

export const START_TIME = Date.parse('2026-03-10T12:00:00.000Z');
export const TEST_ORIGIN = 'http://localhost:3000';
/** What a browser sends for a password: 32 bytes. Any will do here. */
export const TEST_PASSWORD_KEY = 'k'.repeat(42) + 'A';

const MIGRATIONS_DIR = new URL('../../../database/migrations/', import.meta.url);
const WRANGLER_CONFIG = fileURLToPath(
  new URL('../../../apps/api/wrangler.toml', import.meta.url),
);

const LIMITER_NAMES = ['RL_AUTH', 'RL_JOIN', 'RL_WRITE', 'RL_SYNC', 'RL_READ'] as const;
export type LimiterName = (typeof LIMITER_NAMES)[number];

export class FakeLimiter {
  mode: 'allow' | 'deny' | 'throw' | 'missing' = 'allow';
  maxPerKey = Infinity;
  keys: string[] = [];

  async limit({ key }: { key: string }): Promise<{ success: boolean }> {
    this.keys.push(key);
    if (this.mode === 'throw') throw new Error('limiter down');
    const used = this.keys.filter((seen) => seen === key).length;
    return { success: this.mode !== 'deny' && used <= this.maxPerKey };
  }
}

export interface ApiResult<T> {
  status: number;
  headers: Headers;
  /** Raw Set-Cookie header values. */
  setCookies: string[];
  /** Parsed JSON; null for an empty body. */
  body: T;
}

export interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string | null>;
  csrf?: boolean;
}

export class TestClient {
  readonly cookies = new Map<string, string>();
  ip = '203.0.113.1';

  constructor(private readonly send: (request: Request) => Promise<Response>) {}

  get<T = unknown>(path: string) {
    return this.request<T>('GET', path);
  }
  post<T = unknown>(path: string, body?: unknown) {
    return this.request<T>('POST', path, { body });
  }
  patch<T = unknown>(path: string, body?: unknown) {
    return this.request<T>('PATCH', path, { body });
  }
  delete<T = unknown>(path: string) {
    return this.request<T>('DELETE', path);
  }

  async request<T = unknown>(
    method: string,
    path: string,
    { body, headers: overrides = {}, csrf = true }: RequestOptions = {},
  ): Promise<ApiResult<T>> {
    const needsToken = csrf && !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (needsToken && !this.cookies.has('sq_csrf')) await this.get('/v1/auth/csrf');

    const headers = new Headers({ Origin: TEST_ORIGIN, 'CF-Connecting-IP': this.ip });
    if (this.cookies.size > 0) {
      headers.set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    }
    if (needsToken) headers.set('X-CSRF-Token', this.cookies.get('sq_csrf') ?? '');
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    for (const [name, value] of Object.entries(overrides)) {
      if (value === null) headers.delete(name);
      else headers.set(name, value);
    }

    const response = await this.send(
      new Request(`https://api.test${path}`, {
        method,
        headers,
        ...(body !== undefined && {
          body: typeof body === 'string' ? body : JSON.stringify(body),
        }),
      }),
    );
    const setCookies = response.headers.getSetCookie();
    for (const cookie of setCookies) this.store(cookie);
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      setCookies,
      body: (text === '' ? null : JSON.parse(text)) as T,
    };
  }

  private store(setCookie: string): void {
    const [pair = '', ...attributes] = setCookie.split(';').map((part) => part.trim());
    const name = pair.slice(0, pair.indexOf('='));
    if (attributes.includes('Max-Age=0')) this.cookies.delete(name);
    else this.cookies.set(name, decodeURIComponent(pair.slice(name.length + 1)));
  }
}

function defaultVars(): Pick<
  Env,
  'SESSION_SECRET' | 'PASSWORD_SECRET' | 'ALLOWED_ORIGINS' | 'ENVIRONMENT'
> {
  return {
    SESSION_SECRET: 'test-secret',
    PASSWORD_SECRET: 'test-password-secret',
    ALLOWED_ORIGINS: TEST_ORIGIN,
    ENVIRONMENT: 'development',
  };
}

function defaultLimits(): Record<LimiterName, FakeLimiter> {
  return {
    RL_AUTH: new FakeLimiter(),
    RL_JOIN: new FakeLimiter(),
    RL_WRITE: new FakeLimiter(),
    RL_SYNC: new FakeLimiter(),
    RL_READ: new FakeLimiter(),
  };
}

export async function startTestApi() {
  const platform = await getPlatformProxy<Env>({
    configPath: WRANGLER_CONFIG,
    persist: false,
    remoteBindings: false,
  });
  const db = platform.env.DB;

  for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
    if (!file.endsWith('.sql')) continue;
    const sql = readFileSync(new URL(file, MIGRATIONS_DIR), 'utf8');
    await db.batch(unstable_splitSqlQuery(sql).map((statement) => db.prepare(statement)));
  }

  const clock = { now: START_TIME };
  const app = createApp({ now: () => clock.now });

  const api = {
    app,
    db,
    clock,
    vars: defaultVars(),
    limits: defaultLimits(),

    env(): Env {
      const env: Env = { DB: db, ...api.vars };
      for (const name of LIMITER_NAMES) {
        if (api.limits[name].mode !== 'missing') env[name] = api.limits[name];
      }
      return env;
    },

    client(): TestClient {
      return new TestClient(async (request) => app.fetch(request, api.env()));
    },

    async register(username: string, displayName = username): Promise<TestClient> {
      const client = api.client();
      const res = await client.post<AccountResponse>('/v1/auth/register', {
        username,
        displayName,
        passwordKey: TEST_PASSWORD_KEY,
      });
      expect(res.status).toBe(201);
      return client;
    },

    async signIn(username: string, displayName = username): Promise<TestClient> {
      const id = crypto.randomUUID();
      const { token, insert } = newSession(id, clock.now);
      await db.batch([
        db
          .prepare(
            `INSERT INTO users (id, username, display_name, password_hash)
             VALUES (?, ?, ?, 'no-password')`,
          )
          .bind(id, username, displayName),
        db.prepare(insert.sql).bind(...insert.params),
      ]);
      const client = api.client();
      client.cookies.set('sq_session', token);
      await client.get('/v1/auth/csrf');
      return client;
    },

    async rows<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]> {
      return (
        await db
          .prepare(sql)
          .bind(...params)
          .all<T>()
      ).results;
    },

    async reset(): Promise<void> {
      // Every other table references users with ON DELETE CASCADE.
      await db.prepare('DELETE FROM users').run();
      api.vars = defaultVars();
      api.limits = defaultLimits();
      clock.now = START_TIME;
    },

    stop: () => platform.dispose(),
  };
  return api;
}

export type TestApi = Awaited<ReturnType<typeof startTestApi>>;

/** Asserts the exact error envelope and returns its content. */
export function expectError(
  res: ApiResult<unknown>,
  status: number,
  code: ApiErrorCode,
): ApiErrorBody['error'] {
  expect({ status: res.status, body: res.body }).toMatchObject({
    status,
    body: { error: { code } },
  });
  const { error, ...rest } = res.body as ApiErrorBody;
  expect(rest).toEqual({});
  expect(typeof error.message).toBe('string');
  expect(error.message).not.toBe('');
  return error;
}
