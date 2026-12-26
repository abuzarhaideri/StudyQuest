/** API client: CSRF, session handling and one error model (Requirements 15.1-15.3). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, parseRetryAfter } from '../../../apps/web/src/lib/api/client';
import { ApiError } from '../../../apps/web/src/lib/api/errors';

const BASE = 'https://api.example.test';

interface Sent {
  method: string;
  path: string;
  headers: Record<string, string>;
  init: RequestInit;
}

type Reply = Response | Error | ((sent: Sent) => Response | Promise<Response>);

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

function failure(status: number, code: string, headers?: Record<string, string>) {
  return json(status, { error: { code, message: `server says ${code}` } }, headers);
}

/** Answers with `replies` in order; CSRF tokens are handed out as t1, t2, ... */
function setup(replies: Reply[], options: { baseUrl?: string; timeoutMs?: number } = {}) {
  const sent: Sent[] = [];
  let tokens = 0;
  const client = new ApiClient({
    baseUrl: BASE,
    ...options,
    fetch: async (input, init = {}) => {
      const request = {
        method: init.method ?? 'GET',
        path: String(input).replace(BASE, ''),
        headers: init.headers as Record<string, string>,
        init,
      };
      sent.push(request);
      if (request.path === '/v1/auth/csrf') {
        return json(200, { csrfToken: `t${++tokens}` });
      }
      const reply = replies.shift();
      if (reply === undefined) throw new Error('Unexpected request');
      if (reply instanceof Error) throw reply;
      return typeof reply === 'function' ? reply(request) : reply;
    },
  });
  return {
    client,
    sent,
    paths: () => sent.map(({ method, path }) => `${method} ${path}`),
  };
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (!(error instanceof ApiError)) throw new Error(`Not an ApiError: ${String(error)}`);
  return error;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('requests', () => {
  it('reads without a CSRF token, with cookies and without the HTTP cache', async () => {
    const { client, sent } = setup([json(200, { groups: [] })]);
    expect(await client.get('/groups')).toEqual({ groups: [] });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: 'GET', path: '/v1/groups', headers: {} });
    expect(sent[0]?.init).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });

  it('accepts a base URL with a trailing slash', async () => {
    const { client, sent } = setup([json(200, {})], { baseUrl: `${BASE}/` });
    await client.get('/groups');
    expect(sent[0]?.path).toBe('/v1/groups');
  });

  it('fetches the CSRF token once and sends it with every write', async () => {
    const { client, sent, paths } = setup([
      json(201, {}),
      new Response(null, { status: 204 }),
    ]);
    await client.post('/groups', { name: 'Maths' });
    expect(await client.delete('/groups/1')).toBeUndefined();
    expect(paths()).toEqual([
      'GET /v1/auth/csrf',
      'POST /v1/groups',
      'DELETE /v1/groups/1',
    ]);
    expect(sent[1]?.headers).toEqual({
      'Content-Type': 'application/json',
      'X-CSRF-Token': 't1',
    });
    expect(sent[1]?.init.body).toBe('{"name":"Maths"}');
    expect(sent[2]?.headers).toEqual({ 'X-CSRF-Token': 't1' });
  });

  it('shares one token request between simultaneous writes', async () => {
    const { client, paths } = setup([json(200, {}), json(200, {})]);
    await Promise.all([client.post('/a'), client.post('/b')]);
    expect(paths().filter((path) => path.endsWith('/csrf'))).toHaveLength(1);
  });

  it('gets a new token and retries once when the token is refused', async () => {
    const { client, sent } = setup([failure(403, 'CSRF_INVALID'), json(200, { ok: 1 })]);
    expect(await client.post('/groups', {})).toEqual({ ok: 1 });
    expect(sent.map(({ headers }) => headers['X-CSRF-Token'])).toEqual([
      undefined,
      't1',
      undefined,
      't2',
    ]);
  });

  it('gives up when the new token is refused as well', async () => {
    const { client, paths } = setup([
      failure(403, 'CSRF_INVALID'),
      failure(403, 'CSRF_INVALID'),
    ]);
    expect((await errorOf(client.post('/groups', {}))).code).toBe('CSRF_INVALID');
    expect(paths().filter((path) => path === 'POST /v1/groups')).toHaveLength(2);
  });

  it('does not repeat a write that failed for another reason', async () => {
    const { client, paths } = setup([failure(500, 'INTERNAL_ERROR')]);
    await errorOf(client.post('/groups', {}));
    expect(paths()).toEqual(['GET /v1/auth/csrf', 'POST /v1/groups']);
  });

  it('asks for a token again after that request failed', async () => {
    let up = false;
    const client = new ApiClient({
      baseUrl: BASE,
      fetch: async (input) => {
        if (!up) throw new TypeError('Failed to fetch');
        return json(200, { csrfToken: 't', path: String(input) });
      },
    });
    expect((await errorOf(client.post('/a'))).code).toBe('NETWORK_ERROR');
    up = true;
    expect(await client.post('/a')).toMatchObject({ path: `${BASE}/v1/a` });
  });
});

describe('errors', () => {
  it('sends nothing when no API is configured', async () => {
    const { client, sent } = setup([], { baseUrl: '  ' });
    expect(client.configured).toBe(false);
    expect((await errorOf(client.get('/groups'))).code).toBe('NOT_CONFIGURED');
    expect((await errorOf(client.post('/groups', {}))).code).toBe('NOT_CONFIGURED');
    expect(sent).toEqual([]);
  });

  it('keeps the code, message, fields and waiting time of the API', async () => {
    const { client } = setup([
      json(
        429,
        {
          error: { code: 'RATE_LIMITED', message: 'Slow down.', fields: { q: 'No.' } },
        },
        { 'Retry-After': '60' },
      ),
    ]);
    expect(await errorOf(client.get('/x'))).toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
      serverMessage: 'Slow down.',
      fields: { q: 'No.' },
      retryAfterMs: 60_000,
    });
  });

  it('turns a lost connection into NETWORK_ERROR', async () => {
    const { client } = setup([new TypeError('Failed to fetch')]);
    expect(await errorOf(client.get('/x'))).toMatchObject({
      code: 'NETWORK_ERROR',
      status: null,
    });
  });

  it('aborts a request that takes too long', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    const { client } = setup(
      [
        ({ init }) =>
          new Promise((_, reject) => {
            signal = init.signal;
            signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      ],
      { timeoutMs: 1000 },
    );
    const result = errorOf(client.get('/x'));
    await vi.advanceTimersByTimeAsync(999);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect((await result).code).toBe('NETWORK_ERROR');
  });

  it.each([
    ['an HTML error page', 502, '<html>Bad gateway</html>', 'SERVICE_UNAVAILABLE'],
    ['an HTML page with status 200', 200, '<html>Log in</html>', 'SERVICE_UNAVAILABLE'],
    ['a bare 429', 429, '', 'RATE_LIMITED'],
    ['a bare 404', 404, 'nope', 'INTERNAL_ERROR'],
    ['an unknown error code', 500, '{"error":{"code":"NEW"}}', 'SERVICE_UNAVAILABLE'],
    [
      'a code named like an Object member',
      400,
      '{"error":{"code":"toString"}}',
      'INTERNAL_ERROR',
    ],
    ['JSON null', 500, 'null', 'SERVICE_UNAVAILABLE'],
  ])('maps %s', async (_name, status, text, code) => {
    const { client } = setup([new Response(text, { status })]);
    expect(await errorOf(client.get('/x'))).toMatchObject({ code, status });
  });
});

describe('expired sessions', () => {
  it('reports UNAUTHENTICATED from reads and writes', async () => {
    const { client } = setup([
      failure(401, 'UNAUTHENTICATED'),
      failure(401, 'UNAUTHENTICATED'),
    ]);
    const lost = vi.fn();
    client.onUnauthenticated = lost;
    await errorOf(client.get('/groups'));
    await errorOf(client.post('/groups', {}));
    expect(lost).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a wrong password', failure(401, 'INVALID_CREDENTIALS')],
    ['a 401 that is not from the API', new Response('proxy', { status: 401 })],
    ['a server failure', failure(503, 'SERVICE_UNAVAILABLE')],
    ['a lost connection', new TypeError('Failed to fetch')],
  ])('does not take %s for an expired session', async (_name, reply) => {
    const { client } = setup([reply]);
    const lost = vi.fn();
    client.onUnauthenticated = lost;
    await errorOf(client.get('/groups'));
    expect(lost).not.toHaveBeenCalled();
  });

  it('ignores a late refusal from before the last sign-in', async () => {
    let answer: (response: Response) => void = () => undefined;
    const { client } = setup([() => new Promise((resolve) => (answer = resolve))]);
    const lost = vi.fn();
    client.onUnauthenticated = lost;
    const old = errorOf(client.get('/auth/me'));
    client.sessionChanged();
    answer(failure(401, 'UNAUTHENTICATED'));
    expect((await old).code).toBe('UNAUTHENTICATED');
    expect(lost).not.toHaveBeenCalled();
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-03-10T12:00:00Z');
  it.each([
    ['30', 30_000],
    ['0', 0],
    ['Tue, 10 Mar 2026 12:01:00 GMT', 60_000],
    ['Tue, 10 Mar 2026 11:00:00 GMT', 0],
    ['soon', null],
    ['', null],
    [null, null],
  ])('%s', (value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });
});
