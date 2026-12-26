/**
 * API behaviour shared by every route: health, CORS, CSRF, body handling, rate
 * limiting, error envelope, default-deny authentication, and the rule that all SQL
 * is constant text living behind utils/sql.ts (Requirements 1.8, 13.3-13.6, 13.10, 15.1).
 */
import { networkOf } from '../../apps/api/src/middleware/rateLimit';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CsrfResponse } from '@studyquest/shared';
import ts from 'typescript';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { MockInstance } from 'vitest';
import {
  expectError,
  startTestApi,
  TEST_ORIGIN,
  TEST_PASSWORD_KEY,
  type LimiterName,
  type TestApi,
} from './helpers/testApi.ts';

let api: TestApi;
let consoleError: MockInstance<typeof console.error>;

beforeAll(async () => {
  api = await startTestApi();
}, 30_000);
beforeEach(async () => {
  await api.reset();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());
afterAll(() => api.stop());

const EVIL = 'https://evil.example';

function logged(): string {
  return consoleError.mock.calls.flat().join('\n');
}

describe('GET /health', () => {
  it('is public and answers 200 when D1 responds', async () => {
    const res = await api.client().get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('answers 503 without a DB binding', async () => {
    const env = { ...api.env(), DB: undefined };
    const res = await api.app.fetch(new Request('https://api.test/health'), env);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
  });
});

describe('CORS', () => {
  it('names the exact origin, with credentials, on success', async () => {
    const { headers } = await api.client().get('/v1/auth/csrf');
    expect(headers.get('Access-Control-Allow-Origin')).toBe(TEST_ORIGIN);
    expect(headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect(headers.get('Access-Control-Expose-Headers')).toBe('Retry-After');
    expect(headers.get('Vary')).toContain('Origin');
  });

  it.each([
    ['401', 401, () => api.client().get('/v1/auth/me')],
    ['400', 400, () => api.client().post('/v1/auth/login', {})],
    ['403', 403, () => api.client().request('POST', '/v1/auth/login', { csrf: false })],
    ['404', 404, () => api.client().get('/nope')],
    [
      '429',
      429,
      () => {
        api.limits.RL_READ.mode = 'deny';
        return api.client().get('/v1/auth/csrf');
      },
    ],
  ])('sends the same headers on a %s error', async (_name, status, send) => {
    const res = await send();
    expect(res.status).toBe(status);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect(res.headers.get('Access-Control-Expose-Headers')).toBe('Retry-After');
  });

  it('answers preflight without authentication or CSRF', async () => {
    const res = await api.client().request('OPTIONS', '/v1/users/me', {
      headers: {
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'content-type,x-csrf-token',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(TEST_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    const methods = res.headers.get('Access-Control-Allow-Methods')?.split(', ');
    expect(methods).toEqual(['GET', 'POST', 'PATCH', 'DELETE']);
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe(
      'Content-Type, X-CSRF-Token',
    );
  });

  it.each([EVIL, 'null', `${TEST_ORIGIN}.evil.example`, 'http://localhost:30000', ''])(
    'refuses origin %j on reads, writes and preflight',
    async (origin) => {
      const client = await api.signIn('alice');
      for (const [method, path] of [
        ['GET', '/v1/auth/me'],
        ['DELETE', '/v1/users/me'],
        ['OPTIONS', '/v1/users/me'],
      ] as const) {
        const res = await client.request(method, path, { headers: { Origin: origin } });
        expectError(res, 403, 'FORBIDDEN');
        expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
      }
      expect(await api.rows('SELECT id FROM users')).toHaveLength(1);
    },
  );

  it('accepts each origin of a comma-separated list and nothing when unset', async () => {
    api.vars.ALLOWED_ORIGINS = `https://a.example, ${TEST_ORIGIN}`;
    expect((await api.client().get('/health')).status).toBe(200);
    api.vars.ALLOWED_ORIGINS = undefined;
    expectError(await api.client().get('/health'), 403, 'FORBIDDEN');
  });

  it('accepts its own origin, where the web app is served, without configuration', async () => {
    api.vars.ALLOWED_ORIGINS = undefined;
    const own = { headers: { Origin: 'https://api.test' } };
    expect((await api.client().request('GET', '/health', own)).status).toBe(200);
    const other = { headers: { Origin: 'http://api.test' } };
    expectError(await api.client().request('GET', '/health', other), 403, 'FORBIDDEN');
  });

  it('lets requests without an Origin through, without CORS headers', async () => {
    const res = await api
      .client()
      .request('GET', '/health', { headers: { Origin: null } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('CSRF', () => {
  const rename = { displayName: 'Renamed' };

  async function expectRefused(headers: Record<string, string | null>, cookie?: string) {
    const client = await api.signIn('alice');
    if (cookie !== undefined) client.cookies.set('sq_csrf', cookie);
    const res = await client.request('PATCH', '/v1/users/me', { body: rename, headers });
    expectError(res, 403, 'CSRF_INVALID');
    expect(await api.rows('SELECT display_name FROM users')).toEqual([
      { display_name: 'alice' },
    ]);
  }

  it('returns the token in the body and in a script-readable cookie', async () => {
    const client = api.client();
    const res = await client.get<CsrfResponse>('/v1/auth/csrf');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ csrfToken: client.cookies.get('sq_csrf') });
    expect(res.setCookies).toHaveLength(1);
    expect(res.setCookies[0]).toMatch(/^sq_csrf=[\w-]{43}\.[\w-]{43};/);
    expect(res.setCookies[0]).toContain('SameSite=Lax');
    expect(res.setCookies[0]).toContain('Path=/');
    expect(res.setCookies[0]).not.toContain('HttpOnly');
    expect(res.setCookies[0]).not.toContain('Secure');
  });

  it('keeps a valid token across calls but replaces a forged one', async () => {
    const client = api.client();
    const first = await client.get<CsrfResponse>('/v1/auth/csrf');
    const second = await client.get<CsrfResponse>('/v1/auth/csrf');
    expect(second.body).toEqual(first.body);

    client.cookies.set('sq_csrf', 'forged.token');
    const third = await client.get<CsrfResponse>('/v1/auth/csrf');
    expect(third.body.csrfToken).not.toBe('forged.token');
    expect(third.body).not.toEqual(first.body);
  });

  it('accepts a matching, correctly signed token', async () => {
    const client = await api.signIn('alice');
    expect((await client.patch('/v1/users/me', rename)).status).toBe(200);
  });

  it('refuses a missing header', () => expectRefused({ 'X-CSRF-Token': null }));

  it('refuses a missing cookie', async () => {
    const client = await api.signIn('alice');
    const token = client.cookies.get('sq_csrf') ?? '';
    client.cookies.delete('sq_csrf');
    const res = await client.request('PATCH', '/v1/users/me', {
      body: rename,
      csrf: false,
      headers: { 'X-CSRF-Token': token },
    });
    expectError(res, 403, 'CSRF_INVALID');
  });

  it('refuses two different tokens that are both validly signed', async () => {
    const other = await api.client().get<CsrfResponse>('/v1/auth/csrf');
    await expectRefused({ 'X-CSRF-Token': other.body.csrfToken });
  });

  it.each(['abc.def', 'abc', '.', 'a.b.c', `${'A'.repeat(43)}.${'A'.repeat(43)}`])(
    'refuses matching cookie and header with forged signature %j',
    (token) => expectRefused({ 'X-CSRF-Token': token }, token),
  );

  it('refuses a token signed with another secret', async () => {
    const client = await api.signIn('alice');
    api.vars.SESSION_SECRET = 'rotated';
    expectError(await client.patch('/v1/users/me', rename), 403, 'CSRF_INVALID');
  });

  it.each(['/v1/auth/register', '/v1/auth/login', '/v1/auth/logout'])(
    'is required on the public route %s',
    async (path) => {
      const res = await api.client().request('POST', path, { body: {}, csrf: false });
      expectError(res, 403, 'CSRF_INVALID');
    },
  );

  it.each([undefined, ''])('answers 503 when SESSION_SECRET is %j', async (secret) => {
    const client = await api.signIn('alice');
    api.vars.SESSION_SECRET = secret;
    expectError(await client.get('/v1/auth/csrf'), 503, 'SERVICE_UNAVAILABLE');
    expectError(await client.patch('/v1/users/me', rename), 503, 'SERVICE_UNAVAILABLE');
  });
});

describe('request bodies', () => {
  it('refuses more than 16 KB with 413, with or without Content-Length', async () => {
    const body = JSON.stringify({ username: 'alice', password: 'x'.repeat(16 * 1024) });
    const client = api.client();
    expectError(await client.post('/v1/auth/login', body), 413, 'VALIDATION_ERROR');
    const declared = await client.request('POST', '/v1/auth/login', {
      body,
      headers: { 'Content-Length': String(body.length) },
    });
    expectError(declared, 413, 'VALIDATION_ERROR');
    expect(api.limits.RL_AUTH.keys).toEqual([]);
  });

  it('accepts a body of exactly 16 KB', async () => {
    const json = `{"username":"nobody","passwordKey":"${TEST_PASSWORD_KEY}"}`;
    const res = await api.client().post('/v1/auth/login', json.padEnd(16 * 1024));
    expectError(res, 401, 'INVALID_CREDENTIALS');
  });

  it('answers malformed JSON with 400 and neither echoes nor logs it', async () => {
    const res = await api.client().post('/v1/auth/login', '{"password":"hunter2-secret"');
    expectError(res, 400, 'VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
    expect(logged()).not.toContain('hunter2');
  });

  it('answers a missing body or a non-JSON content type with field errors', async () => {
    const none = await api.client().post('/v1/auth/login');
    expect(Object.keys(expectError(none, 400, 'VALIDATION_ERROR').fields ?? {})).toEqual([
      'username',
      'passwordKey',
    ]);
    const form = await api.client().request('POST', '/v1/auth/login', {
      body: 'username=alice&password=x',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expectError(form, 400, 'VALIDATION_ERROR');
  });
});

describe('error envelope', () => {
  it('answers unknown paths with NOT_FOUND', async () => {
    expectError(await api.client().get('/nope'), 404, 'NOT_FOUND');
    const alice = await api.signIn('alice');
    expectError(await alice.get('/v1/nope'), 404, 'NOT_FOUND');
  });

  it('hides unexpected failures from the client and keeps their text out of logs', async () => {
    const DB = {
      prepare() {
        throw new Error('SELECT leaked FROM users near "alice-private"');
      },
    };
    const request = new Request('https://api.test/v1/users/me/alice-private', {
      headers: { Cookie: 'sq_session=raw-token' },
    });
    const res = await api.app.fetch(request, { ...api.env(), DB });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' },
    });
    expect(logged()).toContain('[error] GET');
    expect(logged()).not.toMatch(/alice-private|leaked|raw-token/);
  });

  it('answers 503 on /v1 without a DB binding', async () => {
    const request = new Request('https://api.test/v1/auth/me', {
      headers: { Cookie: 'sq_session=x' },
    });
    const res = await api.app.fetch(request, { ...api.env(), DB: undefined });
    expect(res.status).toBe(503);
  });

  it('forbids caching and content sniffing on success and error', async () => {
    const alice = await api.signIn('alice');
    for (const res of [await alice.get('/v1/auth/me'), await alice.get('/v1/nope')]) {
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    }
  });
});

describe('rate limiting', () => {
  const credentials = { username: 'nobody', passwordKey: TEST_PASSWORD_KEY };

  it('answers 429 with Retry-After once the limit is used up, per IP', async () => {
    api.limits.RL_AUTH.maxPerKey = 2;
    const client = api.client();
    for (let i = 0; i < 2; i += 1) {
      expectError(
        await client.post('/v1/auth/login', credentials),
        401,
        'INVALID_CREDENTIALS',
      );
    }
    const limited = await client.post('/v1/auth/login', credentials);
    expectError(limited, 429, 'RATE_LIMITED');
    expect(limited.headers.get('Retry-After')).toBe('60');

    client.ip = '203.0.113.2';
    expectError(
      await client.post('/v1/auth/login', credentials),
      401,
      'INVALID_CREDENTIALS',
    );
    expect(new Set(api.limits.RL_AUTH.keys)).toEqual(
      new Set(['ip:203.0.113.1', 'ip:203.0.113.2']),
    );
  });

  it('counts invalid bodies too', async () => {
    await api.client().post('/v1/auth/register', {});
    expect(api.limits.RL_AUTH.keys).toHaveLength(1);
  });

  it('keys signed-in calls by user and unknown addresses by a shared key', async () => {
    const alice = await api.signIn('alice');
    api.limits.RL_READ.keys = [];
    await alice.get('/v1/auth/me');
    const [{ id } = { id: '' }] = await api.rows<{ id: string }>('SELECT id FROM users');
    expect(api.limits.RL_READ.keys).toEqual([`user:${id}`]);

    await api.client().request('GET', '/v1/auth/csrf', {
      headers: { 'CF-Connecting-IP': null },
    });
    expect(api.limits.RL_READ.keys).toContain('ip:unknown');
  });

  it.each(['missing', 'throw'] as const)(
    'fails closed for auth and write when the limiter is in state %s',
    async (mode) => {
      const alice = await api.signIn('alice');
      api.limits.RL_AUTH.mode = mode;
      api.limits.RL_WRITE.mode = mode;
      for (const send of [
        () => alice.post('/v1/auth/login', credentials),
        () =>
          alice.post('/v1/auth/register', {
            ...credentials,
            displayName: 'Nobody',
          }),
        () => alice.post('/v1/auth/logout'),
        () => alice.patch('/v1/users/me', { displayName: 'X' }),
        () => alice.delete('/v1/users/me'),
      ]) {
        const res = await send();
        expectError(res, 503, 'SERVICE_UNAVAILABLE');
        expect(res.headers.get('Retry-After')).toBe('60');
      }
      expect(await api.rows('SELECT username, display_name FROM users')).toEqual([
        { username: 'alice', display_name: 'alice' },
      ]);
      expect((await alice.get('/v1/auth/me')).status).toBe(200);
    },
  );

  it.each(['missing', 'throw'] as const)(
    'fails open for reads, with an alert, when the limiter is in state %s',
    async (mode) => {
      const alice = await api.signIn('alice');
      api.limits.RL_READ.mode = mode;
      expect((await alice.get('/v1/auth/me')).status).toBe(200);
      expect(logged()).toContain('RL_READ unavailable, failing open');
    },
  );

  it('still enforces the read limit when the limiter works', async () => {
    const alice = await api.signIn('alice');
    api.limits.RL_READ.mode = 'deny';
    expectError(await alice.get('/v1/auth/me'), 429, 'RATE_LIMITED');
  });

  it('declares every limiter in wrangler.toml with its own namespace', () => {
    const toml = readFileSync(
      fileURLToPath(new URL('../../apps/api/wrangler.toml', import.meta.url)),
      'utf8',
    );
    const found = [
      ...toml.matchAll(
        /name = "(RL_\w+)"\nnamespace_id = "(\d+)"\nsimple = \{ limit = (\d+), period = (\d+) \}/g,
      ),
    ];
    expect(
      Object.fromEntries(
        found.map(([, name, , limit, period]) => [name, [limit, period]]),
      ),
    ).toEqual({
      RL_AUTH: ['10', '60'],
      RL_JOIN: ['5', '60'],
      RL_WRITE: ['20', '60'],
      RL_SYNC: ['30', '60'],
      RL_READ: ['60', '60'],
    });
    expect(new Set(found.map(([, , namespace]) => namespace)).size).toBe(5);
  });
});

// These read the live route table, so routes added later are covered automatically.
describe('the network that is counted', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '::ffff:203.0.113.7'],
    ['unknown', 'unknown'],
    ['2001:db8:1:2::1', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002:0003:0004:0005:0006', '2001:db8:1:2::/64'],
    ['2001:db8:1:3::1', '2001:db8:1:3::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('%s belongs to %s', (ip, network) => {
    expect(networkOf(ip)).toBe(network);
  });
});

describe('every registered /v1 route', () => {
  const PUBLIC = [
    'GET /v1/auth/csrf',
    'POST /v1/auth/register',
    'POST /v1/auth/login',
    'POST /v1/auth/logout',
  ];

  function protectedRoutes(): { method: string; path: string }[] {
    const seen = new Set(
      api.app.routes
        .filter(({ method, path }) => method !== 'ALL' && path.startsWith('/v1/'))
        .map(({ method, path }) => `${method} ${path}`),
    );
    for (const route of PUBLIC) expect(seen.delete(route)).toBe(true);
    return [...seen].map((route) => {
      const [method = '', pattern = ''] = route.split(' ');
      return { method, path: pattern.replace(/:\w+/g, 'x') };
    });
  }

  it('answers 401 without a session unless it is on the public list', async () => {
    const routes = protectedRoutes();
    expect(routes).toContainEqual({ method: 'GET', path: '/v1/auth/me' });
    for (const { method, path } of [
      ...routes,
      { method: 'POST', path: '/v1/not-a-route' },
    ]) {
      const res = await api.client().request(method, path);
      expect({ method, path, status: res.status }).toEqual({ method, path, status: 401 });
      expectError(res, 401, 'UNAUTHENTICATED');
    }
  });

  it('is rate limited: writes fail closed, reads consult RL_READ', async () => {
    const alice = await api.signIn('alice');
    const failClosed: LimiterName[] = ['RL_AUTH', 'RL_JOIN', 'RL_WRITE', 'RL_SYNC'];
    for (const name of failClosed) api.limits[name].mode = 'missing';
    api.limits.RL_READ.mode = 'deny';
    for (const { method, path } of protectedRoutes()) {
      const { status } = await alice.request(method, path);
      const expected = method === 'GET' ? 429 : 503;
      expect({ method, path, status }).toEqual({ method, path, status: expected });
    }
  });
});

describe('SQL discipline (source scan, 13.4)', () => {
  const SRC = fileURLToPath(new URL('../../apps/api/src', import.meta.url));
  const SQL_HELPER = join('utils', 'sql.ts');
  const SQL_TEXT =
    /\b(SELECT|INSERT|UPDATE|DELETE|REPLACE|FROM|WHERE|JOIN|VALUES|SET|ORDER BY|LIMIT)\b/;
  const HELPERS = new Set(['query', 'queryFirst', 'execute']);

  /** Reports direct D1 access and any SQL text that is not a compile-time constant. */
  function violations(file: string, source: string): string[] {
    const found: string[] = [];
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.ES2022, true);
    const report = (node: ts.Node, what: string) => {
      const { line } = tree.getLineAndCharacterOfPosition(node.getStart());
      found.push(`${file}:${line + 1} ${what}`);
    };

    const isConstant = (node: ts.Expression): boolean =>
      ts.isStringLiteralLike(node) ||
      (ts.isIdentifier(node) && /^[A-Z][A-Z0-9_]*$/.test(node.text));

    const visit = (node: ts.Node): void => {
      if (ts.isTemplateExpression(node) && SQL_TEXT.test(node.getText())) {
        report(node, 'interpolated SQL');
      }
      if (
        ts.isBinaryExpression(node) &&
        [ts.SyntaxKind.PlusToken, ts.SyntaxKind.PlusEqualsToken].includes(
          node.operatorToken.kind,
        ) &&
        SQL_TEXT.test(node.getText())
      ) {
        report(node, 'concatenated SQL');
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (
          ts.isPropertyAccessExpression(callee) &&
          (callee.name.text === 'prepare' ||
            (callee.name.text === 'exec' && /\bdb$/i.test(callee.expression.getText())))
        ) {
          report(node, 'direct D1 access');
        }
        const sql = node.arguments[1];
        if (
          ts.isIdentifier(callee) &&
          HELPERS.has(callee.text) &&
          (!sql || !isConstant(sql))
        ) {
          report(node, 'SQL argument is not a constant');
        }
      }
      if (
        ts.isPropertyAssignment(node) &&
        node.name.getText() === 'sql' &&
        !isConstant(node.initializer)
      ) {
        report(node, 'SQL argument is not a constant');
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
  }

  it('finds no direct D1 access or built SQL outside utils/sql.ts', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.ts'),
    );
    expect(files).toContain(SQL_HELPER);
    expect(files.length).toBeGreaterThan(15);
    const found = files
      .filter((file) => file !== SQL_HELPER)
      .flatMap((file) => violations(file, readFileSync(join(SRC, file), 'utf8')));
    expect(found).toEqual([]);
  });

  it.each([
    ['c.env.DB.prepare("SELECT 1")', 'direct D1 access'],
    ['db.exec("DROP TABLE users")', 'direct D1 access'],
    ['const q = `SELECT * FROM users WHERE id = ${id}`', 'interpolated SQL'],
    ['const q = "DELETE FROM users WHERE id = " + id', 'concatenated SQL'],
    ['query(db, sort(text), [])', 'SQL argument is not a constant'],
    ['batch(db, [{ sql: build(), params: [] }])', 'SQL argument is not a constant'],
  ])('would catch %s', (source, expected) => {
    expect(violations('sample.ts', source).join()).toContain(expected);
  });

  it('allows literal SQL with bound parameters', () => {
    const source = 'queryFirst(db, `SELECT id FROM users WHERE id = ?`, [id])';
    expect(violations('sample.ts', source)).toEqual([]);
  });
});
