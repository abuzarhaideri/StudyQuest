/** Session state (Requirements 1.9, 11.5, 15.2, 15.3). */
import type { AccountResponse } from '@studyquest/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthStore,
  type SessionNews,
} from '../../../apps/web/src/features/authentication/authStore';
import { ApiClient } from '../../../apps/web/src/lib/api/client';
import { createCloudApi } from '../../../apps/web/src/lib/api/cloudApi';

const ALICE = { id: 'a', username: 'alice', displayName: 'Alice' };
const BOB = { id: 'b', username: 'bob', displayName: 'Bob' };
const CREDENTIALS = { username: 'alice', password: 'correct horse' };

/** A tiny API: `session` is the account the cookie belongs to. */
let session: typeof ALICE | null;
let mode: 'up' | 'offline' | 'broken';
let news: SessionNews[];
let requests: string[];
let delays: Record<string, Promise<void>>;

const ok = (user: typeof ALICE) =>
  new Response(JSON.stringify({ user } satisfies AccountResponse));
const refuse = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, message: '' } }), { status });

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit) {
  const path = String(input).replace('https://api.test/v1', '');
  requests.push(`${init?.method} ${path}`);
  if (mode === 'offline') throw new TypeError('Failed to fetch');
  if (mode === 'broken') return new Response('<h1>502</h1>', { status: 502 });
  if (path === '/auth/csrf') return new Response('{"csrfToken":"t"}');
  const answer = (() => {
    if (path === '/auth/login') return ok((session = ALICE));
    if (!session) return refuse(401, 'UNAUTHENTICATED');
    if (init?.method === 'PATCH') {
      return ok((session = { ...session, ...JSON.parse(String(init.body)) }));
    }
    if (path === '/auth/me') return ok(session);
    session = null;
    return new Response(null, { status: 204 });
  })();
  await delays[path];
  return answer;
}

function createStore(baseUrl = 'https://api.test') {
  const client = new ApiClient({ baseUrl, fetch: fakeFetch });
  const api = createCloudApi(client, async () => 'key');
  return { api, store: new AuthStore(client, api, (item) => news.push(item)) };
}

beforeEach(() => {
  session = null;
  mode = 'up';
  news = [];
  requests = [];
  delays = {};
});

describe('AuthStore', () => {
  it('is purely local without an API address', async () => {
    const { store } = createStore('');
    await store.refresh();
    store.heardFromOtherTab('signed-in');
    expect(store.getState()).toEqual({ status: 'not-configured' });
    expect(requests).toEqual([]);
  });

  it('finds an existing session, or none', async () => {
    const { store } = createStore();
    expect(store.getState()).toEqual({ status: 'loading' });
    await store.refresh();
    expect(store.getState()).toEqual({ status: 'signed-out', expired: false });
    session = ALICE;
    await store.refresh();
    expect(store.getState()).toEqual({ status: 'signed-in', account: ALICE });
  });

  it.each(['offline', 'broken'] as const)(
    'does not know the session while the API is %s, and recovers',
    async (failure) => {
      session = ALICE;
      mode = failure;
      const { store } = createStore();
      await store.refresh();
      expect(store.getState()).toEqual({ status: 'unknown' });
      mode = 'up';
      await store.refresh();
      expect(store.getState()).toEqual({ status: 'signed-in', account: ALICE });
    },
  );

  it.each(['offline', 'broken'] as const)(
    'stays signed in when the API becomes %s',
    async (failure) => {
      const { store } = createStore();
      await store.login(CREDENTIALS);
      mode = failure;
      await store.refresh();
      expect(store.getState()).toEqual({ status: 'signed-in', account: ALICE });
    },
  );

  it('notices an expired session in any request', async () => {
    const { store, api } = createStore();
    await store.login(CREDENTIALS);
    session = null;
    await expect(api.groups()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(store.getState()).toEqual({ status: 'signed-out', expired: true });
  });

  it('is not signed out by an old answer that arrives after signing in', async () => {
    let release: () => void = () => undefined;
    delays['/auth/me'] = new Promise((resolve) => (release = resolve));
    const { store } = createStore();
    const check = store.refresh();
    await store.login(CREDENTIALS);
    release();
    await check;
    expect(store.getState()).toEqual({ status: 'signed-in', account: ALICE });
  });

  it('signs out, tells other tabs, and is not marked as expired', async () => {
    const { store } = createStore();
    await store.login(CREDENTIALS);
    await store.logout();
    expect(session).toBeNull();
    expect(store.getState()).toEqual({ status: 'signed-out', expired: false });
    expect(news).toEqual(['signed-in', 'signed-out']);
  });

  it('stays signed in when signing out could not reach the server', async () => {
    const { store } = createStore();
    await store.login(CREDENTIALS);
    mode = 'offline';
    await expect(store.logout()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(store.getState()).toMatchObject({ status: 'signed-in' });
    expect(news).toEqual(['signed-in']);
  });

  it('shows a new display name', async () => {
    const { store } = createStore();
    await store.login(CREDENTIALS);
    await store.updateDisplayName('Ally');
    expect(store.getState()).toMatchObject({ account: { displayName: 'Ally' } });
  });

  it('follows sign-ins and sign-outs of other tabs', async () => {
    const { store } = createStore();
    await store.login(CREDENTIALS);
    session = BOB;
    store.heardFromOtherTab('signed-in');
    await vi.waitFor(() =>
      expect(store.getState()).toEqual({ status: 'signed-in', account: BOB }),
    );
    store.heardFromOtherTab('signed-out');
    expect(store.getState()).toEqual({ status: 'signed-out', expired: false });
    // Hearing about it is not news to pass on, or two tabs would never stop.
    expect(news).toEqual(['signed-in']);
  });
});
