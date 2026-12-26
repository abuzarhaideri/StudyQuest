/**
 * Friends and study groups, exercised over HTTP against local D1
 * (Requirements 1.10, 9.6-9.8, 10.1-10.3, 10.5-10.7, 14.5).
 */
import type * as NodeCrypto from 'node:crypto';
import type {
  FriendRequestResponse,
  FriendRequestsResponse,
  FriendsResponse,
  GroupDetailResponse,
  GroupsResponse,
} from '@studyquest/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  expectError,
  startTestApi,
  type ApiResult,
  type TestApi,
  type TestClient,
} from './helpers/testApi.ts';

// Join codes are the only caller asking for exactly 10 bytes. Queued values are used
// first, so tests can force the collisions that real randomness never produces.
const forced = vi.hoisted(() => ({ bytes: [] as Buffer[] }));
vi.mock('node:crypto', async (importOriginal) => {
  const original = await importOriginal<typeof NodeCrypto>();
  return {
    ...original,
    randomBytes: (size: number) =>
      (size === 10 ? forced.bytes.shift() : undefined) ?? original.randomBytes(size),
  };
});

let api: TestApi;

beforeAll(async () => {
  api = await startTestApi();
}, 30_000);
beforeEach(async () => {
  forced.bytes = [];
  await api.reset();
});
afterAll(() => api.stop());

const REQUESTS = '/v1/friends/requests';
const UNKNOWN_CODE = 'ZZZZZZZZZZ';
const UNKNOWN_GROUP = '00000000-0000-4000-8000-000000000000';

/** Every key at any depth, to prove what a response does not contain. */
function allKeys(value: unknown): string[] {
  const keys = new Set<string>();
  JSON.stringify(value, (key, nested: unknown) => {
    if (key !== '' && !/^\d+$/.test(key)) keys.add(key);
    return nested;
  });
  return [...keys].sort();
}

const sortedStatuses = (results: ApiResult<unknown>[]) =>
  results.map((result) => result.status).sort((a, b) => a - b);

async function userId(username: string): Promise<string> {
  const [row] = await api.rows<{ id: string }>(
    'SELECT id FROM users WHERE username = ?',
    username,
  );
  if (!row) throw new Error(`no user ${username}`);
  return row.id;
}

// ─── Friends ─────────────────────────────────────────────────────────────────

const ALICE = { username: 'alice', displayName: 'Alice A' };
const BOBBY = { username: 'bobby', displayName: 'Bobby B' };

describe('friends', () => {
  let alice: TestClient;
  let bobby: TestClient;

  beforeEach(async () => {
    alice = await api.signIn('alice', 'Alice A');
    bobby = await api.signIn('bobby', 'Bobby B');
  });

  const ask = (from: TestClient, username: string) =>
    from.post<FriendRequestResponse>(REQUESTS, { username });
  const accept = (as: TestClient, username: string) =>
    as.post<FriendRequestResponse>(`${REQUESTS}/${username}/accept`);
  const decline = (as: TestClient, username: string) =>
    as.post(`${REQUESTS}/${username}/decline`);
  const friendsOf = async (client: TestClient) =>
    (await client.get<FriendsResponse>('/v1/friends')).body;
  const requestsOf = async (client: TestClient) =>
    (await client.get<FriendRequestsResponse>(REQUESTS)).body;
  const friendships = () =>
    api.rows<{ user_id_a: string; user_id_b: string; status: string }>(
      'SELECT user_id_a, user_id_b, status FROM friendships',
    );

  async function befriend() {
    expect((await ask(alice, 'bobby')).status).toBe(201);
    expect((await accept(bobby, 'alice')).status).toBe(200);
  }

  it('starts empty', async () => {
    expect(await friendsOf(alice)).toEqual({ friends: [] });
    expect(await requestsOf(alice)).toEqual({ incoming: [], outgoing: [] });
  });

  it('goes from request to friendship, visible to both sides', async () => {
    const sent = await ask(alice, ' Bobby ');
    expect(sent.status).toBe(201);
    expect(sent.body).toEqual({ status: 'pending', user: BOBBY });
    expect(await requestsOf(alice)).toEqual({ incoming: [], outgoing: [BOBBY] });
    expect(await requestsOf(bobby)).toEqual({ incoming: [ALICE], outgoing: [] });
    expect(await friendsOf(alice)).toEqual({ friends: [] });
    expect(await friendsOf(bobby)).toEqual({ friends: [] });

    const accepted = await accept(bobby, 'alice');
    expect(accepted.status).toBe(200);
    expect(accepted.body).toEqual({ status: 'accepted', user: ALICE });
    expect(await friendsOf(alice)).toEqual({ friends: [BOBBY] });
    expect(await friendsOf(bobby)).toEqual({ friends: [ALICE] });
    for (const client of [alice, bobby]) {
      expect(await requestsOf(client)).toEqual({ incoming: [], outgoing: [] });
    }
  });

  it('stores one ordered row per pair, whoever asks', async () => {
    const [low = '', high = ''] = [await userId('alice'), await userId('bobby')].sort();
    for (const [from, to] of [
      [alice, 'bobby'],
      [bobby, 'alice'],
    ] as const) {
      expect((await ask(from, to)).status).toBe(201);
      expect(await friendships()).toEqual([
        { user_id_a: low, user_id_b: high, status: 'pending' },
      ]);
      expect((await decline(from, to)).status).toBe(204);
    }
  });

  it('lists several friends and requests by username, without strangers', async () => {
    const zoe = await api.signIn('zoe');
    const carol = await api.signIn('carol');
    const david = await api.signIn('david');
    await ask(zoe, 'alice');
    await ask(carol, 'alice');
    await ask(david, 'bobby');
    const usernames = (users: { username: string }[]) => users.map((u) => u.username);
    expect(usernames((await requestsOf(alice)).incoming)).toEqual(['carol', 'zoe']);
    await accept(alice, 'zoe');
    await accept(alice, 'carol');
    expect(usernames((await friendsOf(alice)).friends)).toEqual(['carol', 'zoe']);
    expect(await friendsOf(bobby)).toEqual({ friends: [] });
  });

  it('accepts at once when the other user had already asked', async () => {
    await ask(alice, 'bobby');
    const crossed = await ask(bobby, 'alice');
    expect(crossed.status).toBe(201);
    expect(crossed.body).toEqual({ status: 'accepted', user: ALICE });
    expect(await friendsOf(alice)).toEqual({ friends: [BOBBY] });
    expect(await requestsOf(alice)).toEqual({ incoming: [], outgoing: [] });
  });

  it('rejects a duplicate request and a request to an existing friend', async () => {
    await ask(alice, 'bobby');
    expectError(await ask(alice, 'bobby'), 409, 'CONFLICT');
    expect((await friendships()).map((row) => row.status)).toEqual(['pending']);
    await accept(bobby, 'alice');
    expectError(await ask(alice, 'bobby'), 409, 'CONFLICT');
    expectError(await ask(bobby, 'alice'), 409, 'CONFLICT');
    expect((await friendships()).map((row) => row.status)).toEqual(['accepted']);
  });

  it('rejects a request to oneself, to nobody, or with an invalid body', async () => {
    const self = expectError(await ask(alice, 'Alice'), 400, 'VALIDATION_ERROR');
    expect(self.fields).toEqual({ username: expect.any(String) });
    expectError(await ask(alice, 'nobody'), 404, 'NOT_FOUND');
    const invalid = expectError(await ask(alice, 'x'), 400, 'VALIDATION_ERROR');
    expect(invalid.fields).toEqual({ username: expect.any(String) });
    expectError(await alice.post(REQUESTS, {}), 400, 'VALIDATION_ERROR');
    expect(await friendships()).toEqual([]);
  });

  it('lets only the recipient accept', async () => {
    const carol = await api.signIn('carol');
    await ask(alice, 'bobby');
    expectError(await accept(alice, 'bobby'), 404, 'NOT_FOUND');
    expectError(await accept(alice, 'alice'), 404, 'NOT_FOUND');
    expectError(await accept(carol, 'alice'), 404, 'NOT_FOUND');
    expectError(await accept(carol, 'bobby'), 404, 'NOT_FOUND');
    expectError(await accept(bobby, 'carol'), 404, 'NOT_FOUND');
    expectError(await accept(bobby, 'nobody'), 404, 'NOT_FOUND');
    expect((await friendships()).map((row) => row.status)).toEqual(['pending']);
  });

  it('lets the recipient decline, after which either side may ask again', async () => {
    await ask(alice, 'bobby');
    const declined = await decline(bobby, 'alice');
    expect(declined.status).toBe(204);
    expect(declined.body).toBeNull();
    expect(await requestsOf(alice)).toEqual({ incoming: [], outgoing: [] });
    expect(await requestsOf(bobby)).toEqual({ incoming: [], outgoing: [] });
    expectError(await accept(bobby, 'alice'), 404, 'NOT_FOUND');
    expectError(await decline(bobby, 'alice'), 404, 'NOT_FOUND');
    expect((await ask(alice, 'bobby')).body.status).toBe('pending');
  });

  it('lets the sender cancel, after which it cannot be accepted', async () => {
    await ask(alice, 'bobby');
    expect((await decline(alice, 'bobby')).status).toBe(204);
    expect(await requestsOf(bobby)).toEqual({ incoming: [], outgoing: [] });
    expectError(await accept(bobby, 'alice'), 404, 'NOT_FOUND');
    expect(await friendships()).toEqual([]);
  });

  it('does not let a third user decline, or a decline end a friendship', async () => {
    const carol = await api.signIn('carol');
    await ask(alice, 'bobby');
    expectError(await decline(carol, 'alice'), 404, 'NOT_FOUND');
    expectError(await decline(carol, 'bobby'), 404, 'NOT_FOUND');
    await accept(bobby, 'alice');
    expectError(await decline(alice, 'bobby'), 404, 'NOT_FOUND');
    expectError(await decline(bobby, 'alice'), 404, 'NOT_FOUND');
    expect(await friendsOf(alice)).toEqual({ friends: [BOBBY] });
  });

  it.each(['requester', 'recipient'])('lets the %s end the friendship', async (who) => {
    await befriend();
    const [actor, other] = who === 'requester' ? [alice, 'bobby'] : [bobby, 'alice'];
    const removed = await actor.delete(`/v1/friends/${other}`);
    expect(removed.status).toBe(204);
    expect(removed.body).toBeNull();
    expect(await friendsOf(alice)).toEqual({ friends: [] });
    expect(await friendsOf(bobby)).toEqual({ friends: [] });
    expectError(await actor.delete(`/v1/friends/${other}`), 404, 'NOT_FOUND');
  });

  it('removes only an accepted friendship of the caller', async () => {
    const carol = await api.signIn('carol');
    await ask(alice, 'bobby');
    expectError(await alice.delete('/v1/friends/bobby'), 404, 'NOT_FOUND');
    await accept(bobby, 'alice');
    expectError(await carol.delete('/v1/friends/alice'), 404, 'NOT_FOUND');
    expectError(await alice.delete('/v1/friends/nobody'), 404, 'NOT_FOUND');
    expect(await friendships()).toHaveLength(1);
  });

  it('describes other users by username and display name only', async () => {
    const carol = await api.signIn('carol');
    const sent = await ask(alice, 'bobby');
    await ask(carol, 'alice');
    const requests = await requestsOf(alice);
    const accepted = await accept(bobby, 'alice');
    const friends = await friendsOf(alice);
    expect(allKeys(sent.body)).toEqual(['displayName', 'status', 'user', 'username']);
    expect(allKeys(accepted.body)).toEqual(['displayName', 'status', 'user', 'username']);
    expect(requests.incoming).toHaveLength(1);
    expect(requests.outgoing).toHaveLength(1);
    expect(allKeys(requests)).toEqual([
      'displayName',
      'incoming',
      'outgoing',
      'username',
    ]);
    expect(friends.friends).toHaveLength(1);
    expect(allKeys(friends)).toEqual(['displayName', 'friends', 'username']);
  });

  it('drops friendships and requests when either account is deleted', async () => {
    const carol = await api.signIn('carol');
    await befriend();
    await ask(carol, 'bobby');
    await ask(bobby, 'carol'); // crossed: friends
    await api.signIn('david');
    await ask(bobby, 'david');
    expect((await bobby.delete('/v1/users/me')).status).toBe(204);
    expect(await friendsOf(alice)).toEqual({ friends: [] });
    expect(await friendsOf(carol)).toEqual({ friends: [] });
    expect(await friendships()).toEqual([]);
    expectError(await alice.delete('/v1/friends/bobby'), 404, 'NOT_FOUND');
    expectError(await ask(alice, 'bobby'), 404, 'NOT_FOUND');
  });

  describe('races', () => {
    it('two crossing requests make one friendship', async () => {
      for (let round = 0; round < 5; round++) {
        const results = await Promise.all([ask(alice, 'bobby'), ask(bobby, 'alice')]);
        expect(sortedStatuses(results)).toEqual([201, 201]);
        expect(results.map((r) => r.body.status).sort()).toEqual(['accepted', 'pending']);
        expect(await friendsOf(alice)).toEqual({ friends: [BOBBY] });
        expect(await friendsOf(bobby)).toEqual({ friends: [ALICE] });
        expect((await alice.delete('/v1/friends/bobby')).status).toBe(204);
      }
    });

    it('the same request sent twice is stored once', async () => {
      const results = await Promise.all([ask(alice, 'bobby'), ask(alice, 'bobby')]);
      expect(sortedStatuses(results)).toEqual([201, 409]);
      expect((await friendships()).map((row) => row.status)).toEqual(['pending']);
    });

    it('a double accept succeeds twice', async () => {
      await ask(alice, 'bobby');
      const results = await Promise.all([accept(bobby, 'alice'), accept(bobby, 'alice')]);
      expect(sortedStatuses(results)).toEqual([200, 200]);
      expect((await friendships()).map((row) => row.status)).toEqual(['accepted']);
    });

    it('accept against cancel has exactly one winner', async () => {
      for (let round = 0; round < 5; round++) {
        await ask(alice, 'bobby');
        const [accepted, cancelled] = await Promise.all([
          accept(bobby, 'alice'),
          decline(alice, 'bobby'),
        ]);
        const { friends } = await friendsOf(alice);
        if (accepted.status === 200) {
          expect(cancelled.status).toBe(404);
          expect(friends).toEqual([BOBBY]);
          await alice.delete('/v1/friends/bobby');
        } else {
          expect(sortedStatuses([accepted, cancelled])).toEqual([204, 404]);
          expect(friends).toEqual([]);
        }
        expect(await requestsOf(bobby)).toEqual({ incoming: [], outgoing: [] });
      }
    });

    it('a request to an account being deleted leaves nothing behind', async () => {
      const results = await Promise.all([
        ask(alice, 'bobby'),
        bobby.delete('/v1/users/me'),
      ]);
      expect([201, 404]).toContain(results[0].status);
      expect(results[1].status).toBe(204);
      expect(await friendships()).toEqual([]);
    });
  });
});

// ─── Groups ──────────────────────────────────────────────────────────────────

describe('groups', () => {
  let owner: TestClient;
  let member: TestClient;
  let outsider: TestClient;
  let id: string;
  let code: string;

  const create = (as: TestClient, name = 'Maths') =>
    as.post<GroupDetailResponse>('/v1/groups', { name });
  const join = (as: TestClient, joinCode: string) =>
    as.post<GroupDetailResponse>('/v1/groups/join', { joinCode });
  const detail = (as: TestClient, groupId = id) =>
    as.get<GroupDetailResponse>(`/v1/groups/${groupId}`);
  const rotate = (as: TestClient, groupId = id) =>
    as.post<GroupDetailResponse>(`/v1/groups/${groupId}/join-code`);
  const remove = (as: TestClient, username: string, groupId = id) =>
    as.delete(`/v1/groups/${groupId}/members/${username}`);
  const groupsOf = async (client: TestClient) =>
    (await client.get<GroupsResponse>('/v1/groups')).body;
  const storedCodes = async () =>
    (await api.rows<{ join_code: string }>('SELECT join_code FROM groups')).map(
      (row) => row.join_code,
    );
  const memberships = () =>
    api.rows<{ username: string; joined_at: string }>(
      `SELECT u.username, m.joined_at FROM group_memberships m
       JOIN users u ON u.id = m.user_id ORDER BY u.username`,
    );
  const memberNames = async () => (await memberships()).map((row) => row.username);

  /** Creates a group and returns its id and code. */
  async function newGroup(as: TestClient, name?: string) {
    const res = await create(as, name);
    expect(res.status).toBe(201);
    const { group } = res.body;
    return { id: group.id, code: group.joinCode ?? '' };
  }

  // 'owner' owns the group, 'member' has joined it, 'outsider' has not.
  beforeEach(async () => {
    owner = await api.signIn('owner', 'The Owner');
    member = await api.signIn('member', 'A Member');
    outsider = await api.signIn('outsider');
    ({ id, code } = await newGroup(owner));
    expect((await join(member, code)).status).toBe(200);
  });

  const MEMBERS = [
    { username: 'owner', displayName: 'The Owner', isOwner: true },
    { username: 'member', displayName: 'A Member', isOwner: false },
  ];

  describe('creating', () => {
    it('makes the creator owner and first member, with a join code', async () => {
      const res = await create(outsider, '  Physics  ');
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        group: {
          id: expect.any(String),
          name: 'Physics',
          isOwner: true,
          memberCount: 1,
          joinCode: expect.stringMatching(/^[A-Z2-7]{10}$/),
        },
        members: [{ username: 'outsider', displayName: 'outsider', isOwner: true }],
      });
      expect((await detail(outsider, res.body.group.id)).body).toEqual(res.body);
    });

    it('draws codes from the whole base32 alphabet, never twice', async () => {
      const codes = await Promise.all(
        Array.from({ length: 60 }, async () => (await newGroup(outsider)).code),
      );
      expect(new Set(codes).size).toBe(60);
      for (const each of codes) expect(each).toMatch(/^[A-Z2-7]{10}$/);
      // 600 characters miss a given one of 32 with probability below 1e-8.
      expect([...new Set(codes.join(''))].sort().join('')).toBe(
        '234567ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      );
    });

    it('maps random bytes to characters without bias', async () => {
      let drawn = '';
      for (let start = 0; start < 256; start += 10) {
        forced.bytes = [Buffer.from(Array.from({ length: 10 }, (_, i) => start + i))];
        const group = await newGroup(outsider);
        drawn += group.code;
        // Codes repeat across the byte range, and two live groups cannot share one.
        await outsider.delete(`/v1/groups/${group.id}`);
      }
      const seen = new Map<string, number>();
      for (const char of drawn.slice(0, 256)) seen.set(char, (seen.get(char) ?? 0) + 1);
      expect(seen.size).toBe(32);
      expect(new Set(seen.values())).toEqual(new Set([8]));
    });

    it.each([{}, { name: '   ' }, { name: 'x'.repeat(51) }, { name: 7 }])(
      'rejects the invalid body %j',
      async (body) => {
        const error = expectError(
          await outsider.post('/v1/groups', body),
          400,
          'VALIDATION_ERROR',
        );
        expect(error.fields).toEqual({ name: expect.any(String) });
        expect(await groupsOf(outsider)).toEqual({ groups: [] });
      },
    );
  });

  describe('join code collisions', () => {
    const bytesFor = (joinCode: string) =>
      Buffer.from(
        [...joinCode].map((char) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char)),
      );

    it('retries creation with another code', async () => {
      forced.bytes = [bytesFor(code), bytesFor(code), bytesFor('BBBBBBBBBB')];
      const res = await create(outsider);
      expect(res.status).toBe(201);
      expect(res.body.group.joinCode).toBe('BBBBBBBBBB');
      expect((await storedCodes()).sort()).toEqual([code, 'BBBBBBBBBB'].sort());
      expect((await groupsOf(outsider)).groups).toHaveLength(1);
    });

    it('retries rotation with another code', async () => {
      const other = await newGroup(outsider);
      forced.bytes = [bytesFor(other.code), bytesFor('CCCCCCCCCC')];
      const res = await rotate(owner);
      expect(res.status).toBe(200);
      expect(res.body.group.joinCode).toBe('CCCCCCCCCC');
    });

    it('retries a removal, which still removes and rotates', async () => {
      const other = await newGroup(outsider);
      forced.bytes = [bytesFor(other.code), bytesFor('DDDDDDDDDD')];
      expect((await remove(owner, 'member')).status).toBe(204);
      expect((await detail(owner)).body.group).toMatchObject({
        memberCount: 1,
        joinCode: 'DDDDDDDDDD',
      });
    });
  });

  describe('joining', () => {
    it('adds the user and returns the group without its code', async () => {
      const res = await join(outsider, ` ${code.toLowerCase()} `);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        group: { id, name: 'Maths', isOwner: false, memberCount: 3 },
        members: [
          ...MEMBERS,
          { username: 'outsider', displayName: 'outsider', isOwner: false },
        ],
      });
    });

    it('is idempotent for members and the owner', async () => {
      const before = await memberships();
      api.clock.now += 60_000;
      const again = await join(member, code);
      expect(again.status).toBe(200);
      expect(again.body.members).toEqual(MEMBERS);
      const asOwner = await join(owner, code);
      expect(asOwner.status).toBe(200);
      expect(asOwner.body.group).toMatchObject({ isOwner: true, joinCode: code });
      expect(await memberships()).toEqual(before);
    });

    it('answers an unknown code without revealing anything', async () => {
      const res = await join(outsider, UNKNOWN_CODE);
      const error = expectError(res, 404, 'INVALID_JOIN_CODE');
      expect(Object.keys(error).sort()).toEqual(['code', 'message']);
      const text = JSON.stringify(res.body);
      for (const secret of [id, code, 'Maths', 'owner']) {
        expect(text).not.toContain(secret);
      }
      expect(await memberNames()).toEqual(['member', 'owner']);
    });

    it('answers a revoked code exactly like one that never existed', async () => {
      await rotate(owner);
      const revoked = await join(outsider, code);
      const unknown = await join(outsider, UNKNOWN_CODE);
      expectError(revoked, 404, 'INVALID_JOIN_CODE');
      expect(revoked.body).toEqual(unknown.body);
    });

    it.each([{}, { joinCode: 'SHORT' }, { joinCode: 'ABCDEFGH01' }])(
      'rejects the malformed body %j',
      async (body) => {
        const error = expectError(
          await outsider.post('/v1/groups/join', body),
          400,
          'VALIDATION_ERROR',
        );
        expect(error.fields).toEqual({ joinCode: expect.any(String) });
      },
    );
  });

  describe('join limiter', () => {
    beforeEach(() => {
      api.limits.RL_JOIN.keys = [];
    });

    it('counts each attempt against both the IP and the user', async () => {
      await join(outsider, UNKNOWN_CODE);
      expect([...api.limits.RL_JOIN.keys].sort()).toEqual([
        'ip:203.0.113.1',
        `user:${await userId('outsider')}`,
      ]);
    });

    it('stops one user who keeps changing IP, even with the right code', async () => {
      api.limits.RL_JOIN.maxPerKey = 5;
      for (let attempt = 0; attempt < 5; attempt++) {
        outsider.ip = `198.51.100.${attempt}`;
        expectError(await join(outsider, UNKNOWN_CODE), 404, 'INVALID_JOIN_CODE');
      }
      outsider.ip = '198.51.100.99';
      const blocked = await join(outsider, code);
      expectError(blocked, 429, 'RATE_LIMITED');
      expect(blocked.headers.get('Retry-After')).toBe('60');
      expect(await memberNames()).toEqual(['member', 'owner']);
    });

    it('stops one IP that keeps changing accounts', async () => {
      api.limits.RL_JOIN.maxPerKey = 5;
      for (let attempt = 0; attempt < 5; attempt++) {
        const guesser = await api.signIn(`guesser_${attempt}`);
        expectError(await join(guesser, UNKNOWN_CODE), 404, 'INVALID_JOIN_CODE');
      }
      expectError(await join(outsider, code), 429, 'RATE_LIMITED');
      expect(await memberNames()).toEqual(['member', 'owner']);
    });

    it('also counts malformed codes', async () => {
      api.limits.RL_JOIN.maxPerKey = 1;
      expectError(await join(outsider, 'x'), 400, 'VALIDATION_ERROR');
      expectError(await join(outsider, code), 429, 'RATE_LIMITED');
    });
  });

  describe('reading', () => {
    it('shows the owner the join code', async () => {
      const res = await detail(owner);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        group: { id, name: 'Maths', isOwner: true, memberCount: 2, joinCode: code },
        members: MEMBERS,
      });
    });

    it('shows a member everything except the join code', async () => {
      const res = await detail(member);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        group: { id, name: 'Maths', isOwner: false, memberCount: 2 },
        members: MEMBERS,
      });
      expect(JSON.stringify(res.body)).not.toContain(code);
    });

    it('answers a non-member exactly as if the group did not exist', async () => {
      const hidden = await detail(outsider);
      const missing = await detail(outsider, UNKNOWN_GROUP);
      expectError(hidden, 404, 'NOT_FOUND');
      expectError(missing, 404, 'NOT_FOUND');
      expect(hidden.body).toEqual(missing.body);
    });

    it('lists only my groups, by name, with the code only where I am owner', async () => {
      const chemistry = await newGroup(member, 'chemistry');
      await newGroup(outsider, 'Biology');
      const mine = await member.get<GroupsResponse>('/v1/groups');
      expect(mine.status).toBe(200);
      expect(mine.body).toEqual({
        groups: [
          {
            id: chemistry.id,
            name: 'chemistry',
            isOwner: true,
            memberCount: 1,
            joinCode: chemistry.code,
          },
          { id, name: 'Maths', isOwner: false, memberCount: 2 },
        ],
      });
    });

    it('never exposes user ids, hashes or other account fields', async () => {
      const groupKeys = ['id', 'isOwner', 'memberCount', 'name'];
      const full = [
        ...groupKeys,
        'displayName',
        'group',
        'joinCode',
        'members',
        'username',
      ].sort();
      const withoutCode = full.filter((key) => key !== 'joinCode');
      const rotated = (await rotate(owner)).body;
      const responses = {
        created: (await create(outsider)).body,
        ownerDetail: (await detail(owner)).body,
        rotated,
        memberDetail: (await detail(member)).body,
        joined: (await join(outsider, rotated.group.joinCode ?? '')).body,
        memberList: await groupsOf(member),
      };
      expect(allKeys(responses.created)).toEqual(full);
      expect(allKeys(responses.ownerDetail)).toEqual(full);
      expect(allKeys(responses.rotated)).toEqual(full);
      expect(allKeys(responses.memberDetail)).toEqual(withoutCode);
      expect(allKeys(responses.joined)).toEqual(withoutCode);
      expect(allKeys(responses.memberList)).toEqual([...groupKeys, 'groups'].sort());
      const text = JSON.stringify(responses);
      for (const name of ['owner', 'member', 'outsider']) {
        expect(text).not.toContain(await userId(name));
      }
    });
  });

  describe('rotating the join code', () => {
    it('gives the owner a new working code and revokes the old one', async () => {
      const res = await rotate(owner);
      expect(res.status).toBe(200);
      const fresh = res.body.group.joinCode ?? '';
      expect(fresh).toMatch(/^[A-Z2-7]{10}$/);
      expect(fresh).not.toBe(code);
      expect(res.body.members).toEqual(MEMBERS);
      expectError(await join(outsider, code), 404, 'INVALID_JOIN_CODE');
      expect((await join(outsider, fresh)).status).toBe(200);
    });

    it('is refused to members, outsiders and for unknown groups', async () => {
      expectError(await rotate(member), 403, 'FORBIDDEN');
      expectError(await rotate(outsider), 404, 'NOT_FOUND');
      expectError(await rotate(owner, UNKNOWN_GROUP), 404, 'NOT_FOUND');
      expect(await storedCodes()).toEqual([code]);
    });
  });

  describe('removing members and leaving', () => {
    it('cuts a removed member off at once, including the code they know', async () => {
      const res = await remove(owner, 'member');
      expect(res.status).toBe(204);
      expect(res.body).toBeNull();
      expectError(await detail(member), 404, 'NOT_FOUND');
      expect(await groupsOf(member)).toEqual({ groups: [] });
      expectError(await join(member, code), 404, 'INVALID_JOIN_CODE');

      const { group, members } = (await detail(owner)).body;
      expect(group.memberCount).toBe(1);
      expect(members.map((each) => each.username)).toEqual(['owner']);
      expect(group.joinCode).toMatch(/^[A-Z2-7]{10}$/);
      expect(group.joinCode).not.toBe(code);
      expect((await join(member, group.joinCode ?? '')).status).toBe(200);
    });

    it('keeps the code when there was nobody to remove', async () => {
      expectError(await remove(owner, 'outsider'), 404, 'NOT_FOUND');
      expectError(await remove(owner, 'nobody'), 404, 'NOT_FOUND');
      expectError(await remove(owner, 'x'), 400, 'VALIDATION_ERROR');
      expect(await storedCodes()).toEqual([code]);
      expect(await memberNames()).toEqual(['member', 'owner']);
    });

    it('touches only the named group', async () => {
      const second = await newGroup(owner, 'Second');
      await join(member, second.code);
      await remove(owner, 'member');
      expect((await detail(member, second.id)).status).toBe(200);
      expect((await detail(owner, second.id)).body.group.joinCode).toBe(second.code);
    });

    it('lets a member leave, and come back with the unchanged code', async () => {
      expect((await remove(member, 'Member')).status).toBe(204);
      expectError(await detail(member), 404, 'NOT_FOUND');
      expect(await groupsOf(member)).toEqual({ groups: [] });
      expectError(await remove(member, 'member'), 404, 'NOT_FOUND');
      expect(await storedCodes()).toEqual([code]);
      expect((await join(member, code)).status).toBe(200);
    });

    it('does not let the owner leave', async () => {
      expectError(await remove(owner, 'owner'), 409, 'CONFLICT');
      expect((await detail(owner)).body.members).toEqual(MEMBERS);
      expect(await storedCodes()).toEqual([code]);
    });

    it('does not let members or outsiders remove anyone', async () => {
      await join(outsider, code);
      expectError(await remove(member, 'outsider'), 403, 'FORBIDDEN');
      expectError(await remove(member, 'owner'), 403, 'FORBIDDEN');
      // The same answer for a name that is not in the group.
      expectError(await remove(member, 'nobody'), 403, 'FORBIDDEN');
      await remove(outsider, 'outsider');
      expectError(await remove(outsider, 'member'), 404, 'NOT_FOUND');
      expectError(await remove(outsider, 'outsider'), 404, 'NOT_FOUND');
      expect(await memberNames()).toEqual(['member', 'owner']);
    });
  });

  describe('deleting', () => {
    it('removes the group for everyone', async () => {
      const res = await owner.delete(`/v1/groups/${id}`);
      expect(res.status).toBe(204);
      expect(res.body).toBeNull();
      expectError(await detail(owner), 404, 'NOT_FOUND');
      expectError(await detail(member), 404, 'NOT_FOUND');
      expect(await groupsOf(member)).toEqual({ groups: [] });
      expectError(await join(outsider, code), 404, 'INVALID_JOIN_CODE');
      expectError(await owner.delete(`/v1/groups/${id}`), 404, 'NOT_FOUND');
      expect(await memberships()).toEqual([]);
    });

    it('is refused to members and outsiders', async () => {
      expectError(await member.delete(`/v1/groups/${id}`), 403, 'FORBIDDEN');
      expectError(await outsider.delete(`/v1/groups/${id}`), 404, 'NOT_FOUND');
      expect((await detail(owner)).status).toBe(200);
    });
  });

  describe('account deletion', () => {
    it('of a member removes the membership and keeps the group', async () => {
      expect((await member.delete('/v1/users/me')).status).toBe(204);
      const { group, members } = (await detail(owner)).body;
      expect(group.memberCount).toBe(1);
      expect(members).toEqual([MEMBERS[0]]);
    });

    it('of the owner removes the group for everyone', async () => {
      const kept = await newGroup(member, 'Kept');
      expect((await owner.delete('/v1/users/me')).status).toBe(204);
      expectError(await detail(member), 404, 'NOT_FOUND');
      expectError(await join(outsider, code), 404, 'INVALID_JOIN_CODE');
      expect((await groupsOf(member)).groups.map((group) => group.id)).toEqual([kept.id]);
      expect(await memberNames()).toEqual(['member']);
    });
  });

  describe('races', () => {
    it('joining twice at once makes one membership', async () => {
      const results = await Promise.all([join(outsider, code), join(outsider, code)]);
      expect(sortedStatuses(results)).toEqual([200, 200]);
      expect(await memberNames()).toEqual(['member', 'outsider', 'owner']);
    });

    it('joining a group while it is deleted leaves nothing behind', async () => {
      for (let round = 0; round < 5; round++) {
        const target = await newGroup(owner, `Round ${round}`);
        const [joined, deleted] = await Promise.all([
          join(outsider, target.code),
          owner.delete(`/v1/groups/${target.id}`),
        ]);
        expect(deleted.status).toBe(204);
        if (joined.status !== 200) expectError(joined, 404, 'INVALID_JOIN_CODE');
        expect(await groupsOf(outsider)).toEqual({ groups: [] });
      }
      expect(await memberNames()).toEqual(['member', 'owner']);
    });

    it('a member rejoining while being removed ends up outside', async () => {
      for (let round = 0; round < 5; round++) {
        const current = (await detail(owner)).body.group.joinCode ?? '';
        expect((await join(member, current)).status).toBe(200);
        const [joined, removed] = await Promise.all([
          join(member, current),
          remove(owner, 'member'),
        ]);
        expect(removed.status).toBe(204);
        if (joined.status !== 200) expectError(joined, 404, 'INVALID_JOIN_CODE');
        expect(await memberNames()).toEqual(['owner']);
      }
    });

    it('removing the same member twice at once never answers 500', async () => {
      const results = await Promise.all([
        remove(owner, 'member'),
        remove(owner, 'member'),
      ]);
      expect(sortedStatuses(results)).toEqual([204, 404]);
      expect(await memberNames()).toEqual(['owner']);
    });

    it('rotating twice at once leaves one valid code', async () => {
      const results = await Promise.all([rotate(owner), rotate(owner)]);
      expect(sortedStatuses(results)).toEqual([200, 200]);
      const [current = ''] = await storedCodes();
      expect(current).not.toBe(code);
      expect((await join(outsider, current)).status).toBe(200);
    });

    it('creating or joining while the account is deleted leaves nothing behind', async () => {
      const [created, joined, deleted] = await Promise.all([
        create(outsider, 'Ghost'),
        join(outsider, code),
        outsider.delete('/v1/users/me'),
      ]);
      expect(deleted.status).toBe(204);
      expect([201, 401]).toContain(created.status);
      expect([200, 401, 404]).toContain(joined.status);
      expect(await storedCodes()).toEqual([code]);
      expect(await memberNames()).toEqual(['member', 'owner']);
    });
  });
});

// ─── Every route ─────────────────────────────────────────────────────────────

describe('every friends and groups route', () => {
  const ROUTES = [
    ['GET', '/v1/friends', 'RL_READ'],
    ['GET', REQUESTS, 'RL_READ'],
    ['POST', REQUESTS, 'RL_WRITE', { username: 'bobby' }],
    ['POST', `${REQUESTS}/bobby/accept`, 'RL_WRITE'],
    ['POST', `${REQUESTS}/bobby/decline`, 'RL_WRITE'],
    ['DELETE', '/v1/friends/bobby', 'RL_WRITE'],
    ['POST', '/v1/groups', 'RL_WRITE', { name: 'Maths' }],
    ['GET', '/v1/groups', 'RL_READ'],
    ['POST', '/v1/groups/join', 'RL_JOIN', { joinCode: UNKNOWN_CODE }],
    ['GET', `/v1/groups/${UNKNOWN_GROUP}`, 'RL_READ'],
    ['DELETE', `/v1/groups/${UNKNOWN_GROUP}`, 'RL_WRITE'],
    ['POST', `/v1/groups/${UNKNOWN_GROUP}/join-code`, 'RL_WRITE'],
    ['DELETE', `/v1/groups/${UNKNOWN_GROUP}/members/bobby`, 'RL_WRITE'],
  ] as const;

  it('is listed here', () => {
    const registered = api.app.routes.filter(
      ({ method, path }) => method !== 'ALL' && /^\/v1\/(friends|groups)\b/.test(path),
    );
    const unique = new Set(registered.map(({ method, path }) => `${method} ${path}`));
    expect(unique.size).toBe(ROUTES.length);
  });

  it.each(ROUTES)('%s %s needs a session and uses %s', async (...route) => {
    const [method, path, limiter, body] = route;
    expectError(
      await api.client().request(method, path, { body }),
      401,
      'UNAUTHENTICATED',
    );
    expect(await api.rows('SELECT id FROM groups')).toEqual([]);

    await api.signIn('bobby');
    const alice = await api.signIn('alice');
    api.limits[limiter].mode = 'deny';
    const limited = await alice.request(method, path, { body });
    expectError(limited, 429, 'RATE_LIMITED');
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect(await api.rows('SELECT id FROM groups')).toEqual([]);
    expect(await api.rows('SELECT status FROM friendships')).toEqual([]);
  });
});
