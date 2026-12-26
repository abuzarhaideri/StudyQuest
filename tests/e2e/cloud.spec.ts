import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import type {
  Account,
  ApiErrorCode,
  DailySummary,
  LeaderboardEntry,
  PublicUser,
} from '@studyquest/shared';
import { expectedPasswordKey } from '../unit/helpers/passwordKey';
import { preferences } from './helpers/studyData';
import { putRecord, readStore, sessionRecord } from './helpers/studyDb';

/**
 * Accounts, leaderboards, friends, groups and background sync in the browser, against
 * a small API that lives in this file (Requirements 1.9, 8.6, 9.1-9.7, 10.1-10.5,
 * 11.5, 12.4, 15.1-15.4).
 */

const ME: Account = { id: 'id-alice', username: 'alice', displayName: 'Alice' };
const BOB: PublicUser = { username: 'bob', displayName: 'Bob B' };
const PASSWORD = 'correct horse battery';
const NOTE = 'private note about cells';

interface Call {
  method: string;
  path: string;
  body: unknown;
}

class MockApi {
  signedIn = false;
  account = { ...ME };
  calls: Call[] = [];
  failure: 'down' | 'hangs' | null = null;
  friends: PublicUser[] = [];
  incoming: PublicUser[] = [];
  outgoing: PublicUser[] = [];
  group = { name: 'Biology club', joinCode: 'ABCDEFGH23', ownerIsMe: false };
  members: PublicUser[] = [BOB];
  scores: LeaderboardEntry[] = [];

  async install(page: Page): Promise<this> {
    await page.route(
      (url) => url.pathname.startsWith('/v1/'),
      (route) => this.handle(route),
    );
    return this;
  }

  sent(method: string, path: string): Call[] {
    return this.calls.filter((call) => call.method === method && call.path === path);
  }

  get summaries(): DailySummary[] {
    return this.sent('POST', '/sync/summary').map(({ body }) => body as DailySummary);
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const call: Call = {
      method: request.method(),
      path: url.pathname.replace('/v1', '') + url.search,
      body: request.postData() ? request.postDataJSON() : undefined,
    };
    this.calls.push(call);
    if (this.failure === 'down') return route.abort('connectionrefused');
    if (this.failure === 'hangs') return;

    const headers = {
      'Access-Control-Allow-Origin': (await request.headerValue('origin')) ?? '*',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Expose-Headers': 'Retry-After',
    };
    const csrfOk =
      call.method === 'GET' || (await request.headerValue('x-csrf-token')) === 'token';
    const [status, body] = csrfOk ? this.answer(call) : fail(403, 'CSRF_INVALID');
    await route.fulfill(
      body === undefined ? { status, headers } : { status, headers, json: body },
    );
  }

  private answer({ method, path, body }: Call): [number, unknown?] {
    const input = (body ?? {}) as Record<string, string>;
    switch (`${method} ${path}`) {
      case 'GET /auth/csrf':
        return [200, { csrfToken: 'token' }];
      case 'POST /auth/register':
        if (input.username === 'taken') return fail(409, 'USERNAME_TAKEN');
        this.account = {
          id: 'id-new',
          username: input.username,
          displayName: input.displayName,
        };
        this.signedIn = true;
        return [201, { user: this.account }];
      case 'POST /auth/login':
        if (input.passwordKey !== expectedPasswordKey('alice', PASSWORD)) {
          return fail(401, 'INVALID_CREDENTIALS');
        }
        this.signedIn = true;
        return [200, { user: this.account }];
      case 'POST /auth/logout':
        this.signedIn = false;
        return [204];
    }
    if (!this.signedIn) return fail(401, 'UNAUTHENTICATED');

    const all = [{ username: this.account.username, displayName: 'Alice' }, ...[BOB]];
    const person = (username: string) => all.find((user) => user.username === username);
    const without = (list: PublicUser[], username: string) =>
      list.filter((user) => user.username !== username);
    switch (`${method} ${path}`) {
      case 'GET /auth/me':
        return [200, { user: this.account }];
      case 'PATCH /users/me':
        this.account = { ...this.account, displayName: input.displayName };
        return [200, { user: this.account }];
      case 'DELETE /users/me':
        this.signedIn = false;
        return [204];
      case 'GET /friends':
        return [200, { friends: this.friends }];
      case 'GET /friends/requests':
        return [200, { incoming: this.incoming, outgoing: this.outgoing }];
      case 'POST /friends/requests': {
        const user = person(input.username);
        if (!user) return fail(404, 'NOT_FOUND');
        if (this.incoming.some(({ username }) => username === user.username)) {
          this.incoming = [];
          this.friends.push(user);
          return [201, { status: 'accepted', user }];
        }
        this.outgoing.push(user);
        return [201, { status: 'pending', user }];
      }
      case 'GET /groups':
        return [200, { groups: this.isMember ? [this.groupBody().group] : [] }];
      case 'POST /groups':
        this.group = { name: input.name, joinCode: 'NEWGROUP22', ownerIsMe: true };
        this.members = [this.account];
        return [201, this.groupBody()];
      case 'POST /groups/join':
        if (input.joinCode !== this.group.joinCode) return fail(404, 'INVALID_JOIN_CODE');
        this.members.push(this.account);
        return [200, this.groupBody()];
      case 'GET /groups/g1':
        return this.isMember ? [200, this.groupBody()] : fail(404, 'NOT_FOUND');
      case 'DELETE /groups/g1':
        this.members = [];
        return [204];
      case 'POST /groups/g1/join-code':
        this.group.joinCode = 'ROTATED234';
        return [200, this.groupBody()];
      case 'GET /leaderboard/friends':
      case 'GET /leaderboard/group/g1':
        return [
          200,
          { entries: this.scores.slice(0, 2), month: '2026-01', selfReported: true },
        ];
      case 'POST /sync/summary':
        return [200, { accepted: true, qualifying: false }];
    }

    const url = new URL(path, 'http://mock');
    if (url.pathname === '/leaderboard/global') {
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      const entries = this.scores.slice(offset, offset + limit);
      return [200, { entries, month: '2026-01', selfReported: true }];
    }
    if (url.pathname === '/users/search') {
      const user = person(url.searchParams.get('q') ?? '');
      return [200, { users: user ? [user] : [] }];
    }
    const [, area, second = '', third = '', fourth] = url.pathname.split('/');
    if (area === 'groups' && third === 'members' && fourth) {
      this.members = without(this.members, fourth);
      this.group.joinCode = 'AFTERKICK2';
      return [204];
    }
    if (area === 'friends' && second === 'requests') {
      const accepted = this.incoming.find(({ username }) => username === third);
      this.incoming = without(this.incoming, third);
      this.outgoing = without(this.outgoing, third);
      if (fourth === 'decline') return [204];
      if (!accepted) return fail(404, 'NOT_FOUND');
      this.friends.push(accepted);
      return [200, { status: 'accepted', user: accepted }];
    }
    if (area === 'friends' && method === 'DELETE') {
      this.friends = without(this.friends, second);
      return [204];
    }
    throw new Error(`The mock API has no answer for ${method} ${path}`);
  }

  private get isMember() {
    return this.members.some(({ username }) => username === this.account.username);
  }

  private groupBody() {
    const { name, joinCode, ownerIsMe } = this.group;
    const owner = ownerIsMe ? this.account.username : BOB.username;
    return {
      group: {
        id: 'g1',
        name,
        isOwner: ownerIsMe,
        memberCount: this.members.length,
        ...(ownerIsMe && { joinCode }),
      },
      members: this.members.map(({ username, displayName }) => ({
        username,
        displayName,
        isOwner: username === owner,
      })),
    };
  }
}

function fail(status: number, code: ApiErrorCode): [number, unknown] {
  return [status, { error: { code, message: `Raw server text for ${code}.` } }];
}

function ranking(count: number): LeaderboardEntry[] {
  return Array.from({ length: count }, (_, i) =>
    i === 1
      ? {
          rank: 2,
          username: ME.username,
          displayName: 'Alice',
          xp: 480,
          currentStreak: 1,
          monthMinutes: 65,
        }
      : {
          rank: i + 1,
          username: `student_${i + 1}`,
          displayName: `Student ${i + 1}`,
          xp: 500 - i * 10,
          currentStreak: 9,
          monthMinutes: 6000,
        },
  );
}

/** Opens the app once so that its database exists, and stores a session in it. */
async function studied(page: Page, id = 'past') {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(async () => {
    await putRecord(
      page,
      'sessions',
      sessionRecord({
        id,
        startedAtUtc: '2026-01-05T09:00:00.000Z',
        durationMin: 95,
        note: NOTE,
        subjectNameSnapshot: 'Secret subject',
      }),
    );
  }).toPass();
}

async function addSessionByHand(page: Page) {
  await page.goto('/sessions');
  await page
    .getByRole('button', { name: /add session/i })
    .first()
    .click();
  await page.getByLabel('Date').fill('2026-01-06');
  await page.getByRole('textbox', { name: /notes/i }).fill('added without the server');
  await page.getByRole('form').getByRole('button', { name: 'Add session' }).click();
  await expect
    .poll(async () => (await readStore(page, 'sessions')).map(({ note }) => note))
    .toContain('added without the server');
}

/** Opens the leaderboard of all users, which is the second tab. */
async function openGlobalBoard(page: Page) {
  await page.goto('/leaderboard');
  await page.getByRole('tab', { name: 'Global' }).click();
}

let api: MockApi;
test.beforeEach(async ({ page }) => {
  api = await new MockApi().install(page);
});

// ─── Signing in ──────────────────────────────────────────────────────────────

test('cloud pages ask to sign in and lead back afterwards (9.4)', async ({ page }) => {
  for (const [path, title] of [
    ['/leaderboard', 'Sign in to see the leaderboards'],
    ['/friends', 'Sign in to add friends'],
    ['/groups', 'Sign in to create or join groups'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  }
  expect(new Set(api.calls.map(({ path }) => path))).toEqual(new Set(['/auth/me']));

  api.members.push(ME);
  await page.goto('/groups/detail?id=g1');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel('Username').fill(' Alice ');
  await page.getByLabel('Password', { exact: true }).fill('wrong password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('form').getByRole('alert')).toHaveText(
    /username and password do not match/i,
  );
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/groups/detail?id=g1');
  await expect(page.getByRole('heading', { name: 'Biology club' })).toBeVisible();
  expect(api.sent('POST', '/auth/login').at(-1)?.body).toEqual({
    username: 'alice',
    passwordKey: expectedPasswordKey('alice', PASSWORD),
  });
});

test('signing in never leads to another site', async ({ page, baseURL }) => {
  api.signedIn = true;
  for (const next of ['//evil.example/', '/\\evil.example', 'https://evil.example/']) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await expect(page).toHaveURL(`${baseURL}/leaderboard`);
  }
});

test('registering checks the form, says what is shared and syncs totals only', async ({
  page,
}) => {
  await studied(page);
  await page.goto('/register');
  const shared = page.getByRole('region', { name: /what is shared/i });
  await expect(shared).toContainText('the date, your timezone and the total minutes');
  await expect(shared).toContainText(
    'your display name, username, XP, current streak and the hours you studied this month.',
  );
  await expect(shared).toContainText(
    'Never leaves this device: sessions, subjects, topics, notes and exams.',
  );

  const username = page.getByLabel('Username');
  const displayName = page.getByLabel('Display name');
  const password = page.getByLabel('Password', { exact: true });
  await expect(username).toHaveAttribute('autocomplete', 'username');
  await expect(password).toHaveAttribute('autocomplete', 'new-password');
  await expect(password).toHaveAttribute('type', 'password');

  const submit = page.getByRole('button', { name: 'Create account' });
  await username.fill('taken');
  await password.fill('short');
  await submit.click();
  await expect(displayName).toBeFocused();
  await expect(displayName).toHaveAttribute('aria-invalid', 'true');
  await expect(displayName).toHaveAccessibleDescription(/Enter a display name\./);
  await expect(password).toHaveAccessibleDescription(/Use at least 10 characters\./);
  expect(api.sent('POST', '/auth/register')).toEqual([]);

  await displayName.fill('Nora N');
  await password.fill(PASSWORD);
  await submit.click();
  await expect(username).toBeFocused();
  await expect(username).toHaveAccessibleDescription(/already taken/);

  await username.fill('nora');
  await submit.click();
  await expect(page).toHaveURL('/leaderboard');
  expect(api.sent('POST', '/auth/register').at(-1)?.body).toEqual({
    username: 'nora',
    displayName: 'Nora N',
    passwordKey: expectedPasswordKey('nora', PASSWORD),
  });

  await expect(page.getByTestId('sync-status')).toHaveText(/^Synced/);
  expect(api.summaries).toEqual([{ day: '2026-01-05', tz: 'UTC', minutes: 95 }]);
  const everythingSent = JSON.stringify(api.calls);
  expect(everythingSent).not.toContain(PASSWORD);
  expect(everythingSent).not.toContain(NOTE);
  expect(everythingSent).not.toContain('Secret subject');
});

// ─── Leaderboards ────────────────────────────────────────────────────────────

test('the leaderboard is labelled, marks my row and has pages', async ({ page }) => {
  api.signedIn = true;
  api.scores = ranking(30);
  await openGlobalBoard(page);

  await expect(page.getByText('Self-reported.', { exact: true })).toBeVisible();
  const table = page.getByRole('table', { name: 'Global leaderboard, page 1' });
  for (const name of ['Rank', 'Name', 'Streak', 'Study time in January', 'XP']) {
    await expect(table.getByRole('columnheader', { name, exact: true })).toBeVisible();
  }
  await expect(table.getByRole('row')).toHaveCount(26);
  const own = table.locator('tr[aria-current="true"]');
  await expect(own).toHaveCount(1);
  await expect(own.getByRole('rowheader')).toHaveText(/^AliceYou@alice/);
  // On the narrowest screens the hours move below the name.
  const hours = own.getByRole('rowheader').getByText('1-day streak, 1h 5m');
  await expect(hours).toBeHidden();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(hours).toBeVisible();
  await expect(own.getByRole('cell')).toHaveCount(2);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(own.getByRole('cell')).toHaveText(['2', '1 day', /^1h 5m/, '480']);

  await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next page' }).click();
  const second = page.getByRole('table', { name: 'Global leaderboard, page 2' });
  await expect(second.getByRole('row')).toHaveCount(6);
  await expect(second.getByRole('row').nth(1)).toContainText('Student 26');
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();

  await page.getByRole('tab', { name: 'Global' }).press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'Friends' })).toBeFocused();
  const friends = page.getByRole('table', { name: 'Friends leaderboard' });
  await expect(friends.getByRole('row')).toHaveCount(3);
  await expect(
    page.getByText('You are 2nd of 2, 20 XP behind Student 1', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Self-reported.', { exact: true })).toBeVisible();
});

test('paging the leaderboard keeps keyboard focus on the pager', async ({ page }) => {
  api.signedIn = true;
  api.scores = ranking(30);
  await openGlobalBoard(page);
  const previous = page.getByRole('button', { name: 'Previous page' });
  const next = page.getByRole('button', { name: 'Next page' });
  await expect(page.getByRole('table')).toBeVisible();
  // Answered only when the test says so, to look at the pager while a page loads.
  let release = () => {};
  await page.route('**/v1/leaderboard/global**', async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.fallback();
  });
  const requests = () =>
    api.calls.filter((c) => c.path.startsWith('/leaderboard/global'));
  const before = requests().length;

  for (const [button, number] of [
    [next, 2],
    [previous, 1],
  ] as const) {
    await button.press('Enter');
    await expect(page.getByRole('table')).toBeHidden();
    await expect(page.getByText(`Page ${number}`, { exact: true })).toBeVisible();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter'); // Ignored while loading.
    release();
    await expect(
      page.getByRole('table', { name: `Global leaderboard, page ${number}` }),
    ).toBeVisible();
    // First or last page: nothing more in this direction, but focus stays.
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
  }
  expect(requests()).toHaveLength(before + 2);
});

test('a failed leaderboard can be loaded again', async ({ page }) => {
  api.signedIn = true;
  api.scores = ranking(3);
  await page.route('**/v1/leaderboard/global**', (route) =>
    route.fulfill({ status: 502, body: '<h1>Bad gateway</h1>' }),
  );
  await openGlobalBoard(page);
  const error = page.getByRole('main').getByRole('alert');
  await expect(error).toContainText('This could not be loaded');
  await page.unroute('**/v1/leaderboard/global**');
  await error.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('table')).toBeVisible();
});

// ─── Groups ──────────────────────────────────────────────────────────────────

test('joining a group by code, and leaving it again', async ({ page }) => {
  api.signedIn = true;
  api.scores = ranking(2);
  await page.goto('/groups');
  await expect(page.getByText(/^No groups yet/)).toBeVisible();

  const code = page.getByLabel('Join code');
  await code.fill('nope');
  await page.getByRole('button', { name: 'Join group' }).click();
  await expect(code).toBeFocused();
  expect(api.sent('POST', '/groups/join')).toEqual([]);

  await code.fill('WRONGCODE2');
  await page.getByRole('button', { name: 'Join group' }).click();
  await expect(code).toHaveAccessibleDescription(/No group has that join code/);

  await code.fill('abcdefgh23');
  await page.getByRole('button', { name: 'Join group' }).click();
  await expect(page).toHaveURL('/groups/detail?id=g1');
  await expect(page.getByRole('heading', { name: 'Biology club' })).toBeVisible();
  expect(api.sent('POST', '/groups/join').at(-1)?.body).toEqual({
    joinCode: 'ABCDEFGH23',
  });
  await expect(page.getByRole('table', { name: 'Group leaderboard' })).toBeVisible();
  await expect(page.getByText('Self-reported.', { exact: true })).toBeVisible();
  // Members neither see the code nor owner actions.
  await expect(page.getByRole('heading', { name: 'Join code' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Remove|Delete)/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Leave group' }).click();
  const dialog = page.getByRole('dialog', { name: 'Leave Biology club?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(api.members).toHaveLength(2);
  await page.getByRole('button', { name: 'Leave group' }).click();
  await dialog.getByRole('button', { name: 'Leave group' }).click();
  await expect(page).toHaveURL('/groups');
  await expect(page.getByText(/^No groups yet/)).toBeVisible();
  expect(api.sent('DELETE', '/groups/g1/members/alice')).toHaveLength(1);
});

test('an owner shares and renews the code, removes a member and deletes the group', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  api.signedIn = true;
  api.scores = ranking(2);
  await page.goto('/groups');
  await page.getByLabel('Group name').fill('  Physics  ');
  await page.getByRole('button', { name: 'Create group' }).click();
  await expect(page.getByRole('heading', { name: 'Physics' })).toBeVisible();
  expect(api.sent('POST', '/groups')[0]?.body).toEqual({ name: 'Physics' });

  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByText('Code copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('NEWGROUP22');

  await page.getByRole('button', { name: 'New code' }).click();
  await page.getByRole('button', { name: 'Make new code' }).click();
  await expect(page.getByText('ROTATED234')).toBeVisible();
  await expect(page.getByText('NEWGROUP22')).toHaveCount(0);

  api.members.push(BOB);
  await page.reload();
  await page.getByRole('button', { name: 'Remove @bob' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove member' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '@bob was removed' }),
  ).toBeFocused();
  await expect(page.getByText('AFTERKICK2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove @bob' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete group' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete group' }).click();
  await expect(page).toHaveURL('/groups');
  expect(api.sent('DELETE', '/groups/g1')).toHaveLength(1);
});

test('a group I was removed from shows nothing any more (10.5)', async ({ page }) => {
  api.signedIn = true;
  await page.goto('/groups/detail?id=g1');
  await expect(page.getByRole('heading', { name: 'Group not found' })).toBeVisible();
  await expect(page.getByText('Biology club')).toHaveCount(0);
});

// ─── Friends ─────────────────────────────────────────────────────────────────

test('friends are listed by their hours this month, also without them', async ({
  page,
}) => {
  api.signedIn = true;
  api.friends = [BOB, { username: 'zoe', displayName: 'Zoe' }];
  const score = { xp: 0, currentStreak: 0, rank: 1 };
  api.scores = [
    { ...score, username: 'zoe', displayName: 'Zoe', currentStreak: 4, monthMinutes: 90 },
    { ...score, username: 'bob', displayName: 'Bob', monthMinutes: 30 },
  ];
  await page.goto('/friends');
  const rows = page.getByRole('region', { name: 'Your friends' }).getByRole('listitem');
  await expect(rows).toHaveText([/Zoe.*4-day streak.*1h 30m/, /Bob.*30m/]);
  await expect(page.getByText('self-reported study time in January')).toBeVisible();

  await page.route('**/v1/leaderboard/friends', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await page.reload();
  await expect(rows).toHaveText([/Bob/, /Zoe/]);
  await expect(rows.first()).not.toContainText('30m');
  await expect(page.getByText(/^Study hours could not be loaded/)).toBeVisible();
  await page.unroute('**/v1/leaderboard/friends');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(rows).toHaveText([/Zoe.*1h 30m/, /Bob.*30m/]);
  await expect(rows.first().locator('..')).toBeFocused();
});

test('finding, accepting and removing friends', async ({ page }) => {
  api.signedIn = true;
  await page.goto('/friends');
  await expect(page.getByText(/^No friends yet/)).toBeVisible();

  const username = page.getByLabel('Username');
  const search = page.getByRole('button', { name: 'Search' });
  const result = page.getByRole('list', { name: 'Search result' });
  await username.fill('nobody_here');
  await search.click();
  await expect(page.getByText('Nobody has the username @nobody_here.')).toBeVisible();
  await username.fill('alice');
  await search.click();
  await expect(result).toContainText('This is you');

  await username.fill('Bob');
  await search.click();
  await result.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Friend request sent to @bob.')).toBeVisible();
  await expect(result).toContainText('Request sent');
  await page.getByRole('button', { name: 'Cancel request to @bob' }).click();
  await expect(page.getByText('Request to @bob cancelled.')).toBeVisible();
  expect(api.outgoing).toEqual([]);

  // Bob asks at the same moment, which the open page does not show yet.
  api.incoming = [BOB];
  await result.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('You and @bob are now friends.')).toBeVisible();
  api.friends = [];

  api.incoming = [BOB, { username: 'spam', displayName: 'Spam' }];
  await page.reload();
  await page.getByRole('button', { name: 'Decline @spam' }).click();
  await expect(page.getByRole('button', { name: 'Decline @spam' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Accept @bob' }).click();
  await expect(page.getByText('You and @bob are now friends.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Requests for you' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove @bob' }).click();
  await page
    .getByRole('dialog', { name: 'Remove @bob?' })
    .getByRole('button', { name: 'Remove friend' })
    .click();
  await expect(page.getByText(/^No friends yet/)).toBeVisible();
  expect(api.friends).toEqual([]);
});

// ─── Local mode ──────────────────────────────────────────────────────────────

test('an expired session falls back to local mode with all data (15.3)', async ({
  page,
}) => {
  api.signedIn = true;
  api.scores = ranking(3);
  await studied(page);
  await page.goto('/leaderboard');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.getByTestId('sync-status')).toHaveText(/^Synced/);
  // The scores load again after a sync, and must not be what finds the session expired.
  await page.waitForLoadState('networkidle');

  api.signedIn = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(
    page.getByRole('heading', { name: 'Your session has expired' }),
  ).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);

  // Local pages say nothing about it and keep their data.
  const nav = page.getByRole('navigation', { name: 'Main navigation' }).first();
  await nav.getByRole('link', { name: 'Sessions' }).click();
  await expect(page.getByText(NOTE)).toBeVisible();
  await expect(page.getByText(/session has expired/i)).toHaveCount(0);
  const before = api.summaries.length;
  await addSessionByHand(page);
  await page.waitForTimeout(3000);
  expect(api.summaries).toHaveLength(before);

  await page.goto('/leaderboard');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Username').fill('alice');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  // What was studied in the meantime follows.
  await expect
    .poll(() => api.summaries.slice(before).map(({ day }) => day))
    .toEqual(['2026-01-06']);
});

for (const failure of ['down', 'hangs'] as const) {
  test(`local features do not notice an API that ${failure}`, async ({ page }) => {
    api.failure = failure;
    await studied(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await addSessionByHand(page);
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
    expect(await readStore(page, 'sessions')).toHaveLength(2);
  });
}

test('cloud pages recover once the API is back', async ({ page }) => {
  api.failure = 'down';
  api.signedIn = true;
  api.scores = ranking(3);
  await page.goto('/leaderboard');
  await expect(
    page.getByRole('heading', { name: "The server can't be reached" }),
  ).toBeVisible();
  api.failure = null;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('table')).toBeVisible();
});

test('offline, cloud pages say so and new totals wait for the connection', async ({
  page,
  context,
}) => {
  api.signedIn = true;
  api.scores = ranking(3);
  await studied(page);
  await page.goto('/leaderboard');
  await expect(page.getByTestId('sync-status')).toHaveText(/^Synced/);
  const before = api.summaries.length;

  await context.setOffline(true);
  await expect(page.getByRole('heading', { name: "You're offline" })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await putRecord(
    page,
    'sessions',
    sessionRecord({ startedAtUtc: '2026-01-07T09:00:00.000Z', durationMin: 40 }),
  );
  await page.waitForTimeout(3000);
  expect(api.summaries).toHaveLength(before);

  await context.setOffline(false);
  await expect(page.getByRole('table')).toBeVisible();
  await expect
    .poll(() => api.summaries.slice(before))
    .toEqual([{ day: '2026-01-07', tz: 'UTC', minutes: 40 }]);
});

// ─── Account settings ────────────────────────────────────────────────────────

test('the account section renames and signs out, keeping local data (11.5)', async ({
  page,
}) => {
  api.signedIn = true;
  await studied(page);
  await page.goto('/settings');
  const account = page.getByRole('region', { name: 'Account' });
  await expect(account).toContainText('Signed in as @alice');
  await expect(account.getByTestId('sync-status')).toHaveText(/^Synced/);

  const name = account.getByRole('textbox', { name: 'Display name' });
  await name.fill(' ');
  await account.getByRole('button', { name: 'Save name' }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(/Enter a display name/);
  await name.fill('Ally');
  await account.getByRole('button', { name: 'Save name' }).click();
  await expect(account.getByText('Your display name is saved.')).toBeVisible();
  expect(api.account.displayName).toBe('Ally');

  // The cookie can only be cleared by the server.
  api.failure = 'down';
  await account.getByRole('button', { name: 'Sign out' }).click();
  await expect(account.getByRole('alert')).toContainText('could not reach the server');
  await expect(account).toContainText('Signed in as @alice');
  api.failure = null;
  await account.getByRole('button', { name: 'Sign out' }).click();
  await expect(account).toContainText('You are using StudyQuest without an account.');
  await expect(account.getByText('You are signed out.')).toBeFocused();
  expect(await readStore(page, 'sessions')).toHaveLength(1);
});

for (const purge of [false, true]) {
  test(`deleting the account ${purge ? 'and' : 'but not'} the local data (1.10)`, async ({
    page,
  }) => {
    api.signedIn = true;
    await studied(page);
    await page.goto('/settings');
    const account = page.getByRole('region', { name: 'Account' });
    await account.getByRole('button', { name: 'Delete account' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete the account @alice?' });
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    expect(api.sent('DELETE', '/users/me')).toEqual([]);
    await dialog
      .getByRole('checkbox', { name: /also delete all study data/i })
      .setChecked(purge);
    await dialog.getByRole('button', { name: 'Delete account' }).click();
    const farewell = purge
      ? 'Your account and all study data on this device are deleted.'
      : 'Your account is deleted. Your study data is still on this device.';
    await expect(account.getByText(farewell)).toBeVisible();
    await expect(account.getByRole('link', { name: 'Create an account' })).toBeVisible();
    expect(api.sent('DELETE', '/users/me')).toHaveLength(1);
    expect(await readStore(page, 'sessions')).toHaveLength(purge ? 0 : 1);
  });
}

test('the profile shows whose it is and leads to the account', async ({ page }) => {
  await studied(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your profile');
  await expect(page.getByText('1h 35m').first()).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Username').fill('alice');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alice');
  await expect(page.getByRole('main').getByText('@alice')).toBeVisible();
  await page.getByRole('link', { name: 'Edit account' }).click();
  await expect(page).toHaveURL('/settings#account');
  await expect(page.getByRole('region', { name: 'Account' })).toBeInViewport();
});

test('signing out in one tab signs the other one out', async ({ page, context }) => {
  api.signedIn = true;
  await page.goto('/leaderboard');
  await expect(page.getByRole('tab', { name: 'Global' })).toBeVisible();
  const other = await context.newPage();
  await api.install(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign in to see the leaderboards' }),
  ).toBeVisible();
});

// ─── Layout and accessibility ────────────────────────────────────────────────

for (const theme of ['light', 'dark'] as const) {
  test(`cloud pages fit a phone and pass axe in the ${theme} theme`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await studied(page);
    await putRecord(page, 'preferences', preferences(theme)[0]);
    await page.setViewportSize({ width: 360, height: 740 });
    api.group = { name: 'W'.repeat(50), joinCode: 'ABCDEFGHJK234567', ownerIsMe: true };
    api.members = [ME, { username: 'x'.repeat(30), displayName: 'M'.repeat(50) }];
    api.incoming = [{ username: 'y'.repeat(30), displayName: 'N'.repeat(50) }];
    api.friends = [BOB];
    api.scores = [
      ...ranking(2),
      {
        rank: 1000,
        username: 'z'.repeat(30),
        displayName: 'Z'.repeat(50),
        xp: 123_450,
        currentStreak: 1000,
        monthMinutes: 44_640,
      },
    ];

    const pages: [signedIn: boolean, path: string, ready: string][] = [
      [false, '/login', 'Sign in'],
      [false, '/register', 'What is shared when you are signed in'],
      [false, '/leaderboard', 'Sign in to see the leaderboards'],
      [true, '/leaderboard', 'Leaderboard'],
      [true, '/friends', 'Requests for you'],
      [true, '/groups', 'Your groups'],
      [true, '/groups/detail?id=g1', 'Members'],
      [true, '/settings', 'Account'],
      [true, '/profile', 'Total study time'],
    ];
    for (const [signedIn, path, ready] of pages) {
      api.signedIn = signedIn;
      await page.goto(path);
      await expect(page.getByRole('heading', { name: ready }).first()).toBeVisible();
      await expect(page.getByText(/^(Loading|Checking)/)).toHaveCount(0);
      await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html)}`),
        path,
      ).toEqual([]);
    }
  });
}
