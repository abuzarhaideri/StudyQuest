import { expect, test, type Page } from '@playwright/test';
import { formatMinutes } from '../../apps/web/src/lib/calculations/format';
import { putRecord, sessionRecord } from './helpers/studyDb';

/**
 * Two people in two browsers against the real API and database: accounts, background
 * sync, leaderboards, friends and groups (Requirements 1, 8, 9, 10 and 16.4), and
 * what leaves the browser on the way (Requirement 11).
 */

const PASSWORD = 'correct horse battery';
const SECRETS = ['Secret subject', 'secret note about cells'];

/** A UTC calendar day, `daysAgo` days before today. */
const day = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

interface Sent {
  method: string;
  path: string;
  body: string;
}

/** Records every request except those for the files of the web app. */
function recordRequests(page: Page, baseURL: string) {
  const sent: Sent[] = [];
  const addresses: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith('http')) return;
    const isFile = url.origin === baseURL && !url.pathname.startsWith('/v1/');
    // An address must not carry private data either.
    if (isFile && request.method() === 'GET' && !request.postData()) {
      addresses.push(url.pathname + url.search + url.hash);
      return;
    }
    sent.push({
      method: request.method(),
      path: url.host + url.pathname,
      body: url.search + (request.postData() ?? ''),
    });
  });
  return { sent, addresses };
}

async function study(page: Page, daysAgo: number, durationMin: number) {
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      startedAtUtc: `${day(daysAgo)}T09:00:00.000Z`,
      durationMin,
      subjectNameSnapshot: SECRETS[0],
      note: SECRETS[1],
    }),
  );
}

async function register(page: Page, username: string, displayName: string) {
  await page.goto('/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Display name').fill(displayName);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL('/leaderboard');
}

test('two students sync, compare, become friends and share a group', async ({
  browser,
  baseURL,
}) => {
  test.slow();
  const options = { baseURL, serviceWorkers: 'block', timezoneId: 'UTC' } as const;
  const alice = await (await browser.newContext(options)).newPage();
  const bob = await (await browser.newContext(options)).newPage();
  const { sent, addresses } = recordRequests(alice, baseURL!);

  // Alice studied before having an account: two full days and one short one.
  await alice.goto('/');
  await expect(
    alice.getByRole('heading', { name: 'Welcome to StudyQuest' }),
  ).toBeVisible();
  await expect(() => study(alice, 3, 30)).toPass();
  await study(alice, 2, 360);
  await study(alice, 1, 400);
  // Nothing leaves the device without an account, except asking whether there is one.
  await alice.waitForTimeout(1000);
  expect(sent.filter(({ path }) => !path.endsWith('/v1/auth/me'))).toEqual([]);

  await Promise.all([register(alice, 'alice', 'Alice A'), register(bob, 'bob', 'Bob B')]);

  // The server works out XP and streak from the totals.
  await expect(alice.getByTestId('sync-status')).toHaveText(/^Synced/, {
    timeout: 20_000,
  });
  // Hours count for the calendar month, which may have begun since she studied.
  const minutesThisMonth = formatMinutes(
    [30, 360, 400].reduce(
      (sum, minutes, i) =>
        day(3 - i).slice(0, 7) === day(0).slice(0, 7) ? sum + minutes : sum,
      0,
    ),
  );
  const own = alice.locator('tr[aria-current="true"]');
  await expect(async () => {
    await alice.getByRole('button', { name: 'Refresh' }).click();
    await expect(own.getByRole('cell')).toHaveText(
      ['1', '2 days', new RegExp(`^${minutesThisMonth}`), '20'],
      { timeout: 2000 },
    );
  }).toPass();
  await expect(own.getByRole('rowheader')).toHaveText(/^Alice A.*@alice/);
  const summaries = sent.filter(
    ({ method, path }) => method === 'POST' && path.endsWith('/sync/summary'),
  );
  expect(summaries.map(({ body }) => JSON.parse(body)).sort(byDay)).toEqual([
    { day: day(3), tz: 'UTC', minutes: 30 },
    { day: day(2), tz: 'UTC', minutes: 360 },
    { day: day(1), tz: 'UTC', minutes: 400 },
  ]);

  // Friends
  await bob.goto('/friends');
  await bob.getByLabel('Username').fill('alice');
  await bob.getByRole('button', { name: 'Search' }).click();
  await bob.getByRole('button', { name: 'Send request' }).click();
  await expect(bob.getByText('Friend request sent to @alice.')).toBeVisible();
  await alice.goto('/friends');
  await alice.getByRole('button', { name: 'Accept @bob' }).click();
  await expect(alice.getByText('You and @bob are now friends.')).toBeVisible();
  await bob.goto('/leaderboard');
  await bob.getByRole('tab', { name: 'Friends' }).click();
  const friends = bob.getByRole('table', { name: 'Friends leaderboard' });
  await expect(friends.getByRole('row')).toHaveCount(3);
  await expect(friends.getByRole('row').nth(1)).toContainText('@alice');
  await expect(friends.getByRole('row').nth(1)).toContainText(minutesThisMonth);

  // Groups
  await alice.goto('/groups');
  await alice.getByLabel('Group name').fill('Biology club');
  await alice.getByRole('button', { name: 'Create group' }).click();
  await expect(alice.getByRole('heading', { name: 'Biology club' })).toBeVisible();
  const code = await alice
    .getByRole('region', { name: 'Join code' })
    .getByText(/^[A-Z2-9]{10,}$/)
    .innerText();
  await bob.goto('/groups');
  await bob.getByLabel('Join code').fill(code.toLowerCase());
  await bob.getByRole('button', { name: 'Join group' }).click();
  const group = bob.getByRole('table', { name: 'Group leaderboard' });
  await expect(group.getByRole('row')).toHaveCount(3);

  // A removed member loses access at once.
  await alice.reload();
  await alice.getByRole('button', { name: 'Remove @bob' }).click();
  await alice.getByRole('dialog').getByRole('button', { name: 'Remove member' }).click();
  await expect(alice.getByText('@bob was removed')).toBeVisible();
  await bob.reload();
  await expect(bob.getByRole('heading', { name: 'Group not found' })).toBeVisible();

  // Signing out and in again, with the cookie and CSRF token of the real server.
  await alice.goto('/settings');
  await alice.getByRole('button', { name: 'Sign out' }).click();
  await expect(alice.getByText('You are signed out.')).toBeVisible();
  await alice.goto('/login');
  await alice.getByLabel('Username').fill('alice');
  await alice.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await alice.getByRole('button', { name: 'Sign in' }).click();
  await expect(alice).toHaveURL('/leaderboard');

  // Deleting the account removes it from everybody's lists.
  await alice.goto('/settings');
  await alice.getByRole('button', { name: 'Delete account' }).click();
  await alice.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(alice.getByText(/^Your account is deleted\./)).toBeVisible();
  await bob.goto('/friends');
  await expect(bob.getByText(/^No friends yet/)).toBeVisible();

  // Everything went to the API, and none of it was private.
  expect(new Set(sent.map(({ path }) => path.split('/')[0])).size).toBe(1);
  const everything = decodeURIComponent([...addresses, JSON.stringify(sent)].join('\n'));
  for (const secret of [...SECRETS, PASSWORD]) expect(everything).not.toContain(secret);
  await alice.context().close();
  await bob.context().close();
});

function byDay(a: { day: string }, b: { day: string }) {
  return a.day.localeCompare(b.day);
}
