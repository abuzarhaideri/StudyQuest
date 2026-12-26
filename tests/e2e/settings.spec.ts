import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Settings, local deletion and storage failures (Requirements 11.3, 11.4, 4.3, 15.5). */

type Records = Record<string, Record<string, unknown>[]>;

/** Writes records straight into the database the app has already created. */
async function seed(page: Page, records: Records) {
  await page.evaluate(
    (input) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('StudyQuest');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(Object.keys(input), 'readwrite');
          for (const [store, rows] of Object.entries(input)) {
            rows.forEach((row) => tx.objectStore(store).put(row));
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    records,
  );
}

async function read(page: Page, store: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('StudyQuest');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction(name).objectStore(name).getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(all.result);
          };
        };
      }),
    store,
  );
}

const DAY = '2026-01-05';
const SAMPLE: Records = {
  subjects: [
    { id: 's1', name: 'Biology', color: null, createdAt: '2026-01-01T00:00:00.000Z' },
  ],
  topics: [
    {
      id: 't1',
      subjectId: 's1',
      name: 'Cells',
      note: 'membranes',
      checkpoints: {
        earlyBird: true,
        intermediate: false,
        revisionDone: false,
        pro: false,
      },
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  sessions: [
    {
      id: 'x1',
      startedAtUtc: `${DAY}T09:00:00.000Z`,
      durationMin: 60,
      subjectId: 's1',
      topicId: 't1',
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
      tz: 'UTC',
      dayLocal: DAY,
      source: 'manual',
      createdAt: `${DAY}T10:00:00.000Z`,
    },
  ],
  exams: [
    {
      id: 'e1',
      title: 'Biology final',
      subjectId: 's1',
      subjectNameSnapshot: null,
      examDateLocal: '2099-06-01',
      note: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  syncQueue: [
    {
      id: DAY,
      dayLocal: DAY,
      tz: 'UTC',
      minutes: 60,
      status: 'synced',
      syncedAt: `${DAY}T11:00:00.000Z`,
      attempts: 1,
      syncedAccountId: 'account',
    },
  ],
};

async function openWithData(page: Page) {
  await page.goto('/settings');
  await expect(page.getByText('0 sessions')).toBeVisible();
  await seed(page, SAMPLE);
  await page.reload();
  await expect(page.getByText('1 session.')).toBeVisible();
}

test('the default timer duration is saved', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('radio', { name: '30 min' })).toBeChecked();
  await page.getByRole('radio', { name: '60 min' }).check({ force: true });
  await expect
    .poll(async () => (await read(page, 'preferences'))[0]?.defaultTimerMin)
    .toBe(60);
  await page.reload();
  await expect(page.getByRole('radio', { name: '60 min' })).toBeChecked();
});

test('exports a CSV and a full backup', async ({ page }) => {
  await openWithData(page);

  const csv = page.waitForEvent('download');
  const exportCsv = page.getByRole('button', { name: 'Export data (CSV)' });
  await exportCsv.click();
  expect((await csv).suggestedFilename()).toMatch(/\.csv$/);
  expect(await readFile(await (await csv).path(), 'utf8')).toContain('Biology');
  await expect(page.getByText('Your export has been downloaded.')).toBeVisible();
  await expect(exportCsv).toBeFocused();

  const json = page.waitForEvent('download');
  const backUp = page.getByRole('button', { name: 'Full backup (JSON)' });
  await backUp.click();
  const backup = JSON.parse(await readFile(await (await json).path(), 'utf8'));
  expect(backup.tables.topics).toEqual(SAMPLE.topics);
  expect(backup.tables.sessions).toEqual(SAMPLE.sessions);
  await expect(page.getByText('Your backup has been downloaded.')).toBeVisible();
  await expect(backUp).toBeFocused();
});

test('a backup restores everything on another device', async ({ page, browser }) => {
  await openWithData(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Full backup (JSON)' }).click();
  const path = await (await download).path();

  const other = await browser.newContext();
  const target = await other.newPage();
  const requests: string[] = [];
  await target.goto(page.url());
  target.on('request', (request) => {
    if (request.method() !== 'GET') requests.push(request.url());
  });
  const choose = target.getByRole('button', { name: 'Choose a backup file' });
  const dialog = target.getByRole('dialog', { name: 'Restore this backup?' });
  const pick = async () => {
    const chooser = target.waitForEvent('filechooser');
    await choose.press('Enter');
    await (await chooser).setFiles(path);
  };

  await pick();
  await expect(dialog).toContainText('1 subject, 1 topic, 1 session and 1 exam');
  await target.keyboard.press('Escape');
  await expect(choose).toBeFocused();
  expect(await read(target, 'sessions')).toEqual([]);

  await pick();
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(
    target.getByText('Restored 1 subject, 1 topic, 1 session and 1 exam.'),
  ).toBeVisible();
  await expect(choose).toBeFocused();
  for (const store of ['subjects', 'topics', 'sessions', 'exams']) {
    // Records from before notes existed get an empty one.
    const expected = SAMPLE[store]!.map((record) => expect.objectContaining(record));
    expect(await read(target, store), store).toEqual(expected);
  }

  // The same file again adds nothing.
  await pick();
  await dialog.getByRole('button', { name: 'Restore' }).click();
  await expect(
    target.getByText('Nothing was added. 4 records were already on this device.'),
  ).toBeVisible();
  expect(requests).toEqual([]);

  await target.goto('/subjects');
  await expect(target.getByRole('link', { name: /biology/i })).toBeVisible();
  await other.close();
});

test('a file that is no backup is refused with a reason', async ({ page }) => {
  await openWithData(page);
  const input = page.locator('input[type="file"]');
  const alert = page.getByRole('main').getByRole('alert');
  const file = (name: string, text: string) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(text),
  });

  await input.setInputFiles(file('export.csv', 'date,minutes'));
  await expect(alert).toContainText('not a StudyQuest backup');

  const empty = JSON.stringify({ app: 'StudyQuest', tables: {} });
  await input.setInputFiles(file('empty.json', empty));
  await expect(alert).toContainText('no records');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await read(page, 'sessions')).toEqual(SAMPLE.sessions);
});

test('nothing is deleted without confirmation', async ({ page }) => {
  await openWithData(page);
  const remove = page.getByRole('button', { name: 'Delete selected data' });
  await expect(remove).toBeDisabled();

  await page.getByRole('checkbox', { name: 'Study sessions' }).check();
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete study sessions?' });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeFocused();

  // Focus stays inside in both directions.
  for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();

  await remove.click();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toBeHidden();
  expect(await read(page, 'sessions')).toHaveLength(1);
});

test('deleting subjects keeps sessions and exams with the names', async ({ page }) => {
  await openWithData(page);
  await page.getByRole('checkbox', { name: 'Subjects and topics' }).check();
  await page.getByRole('button', { name: 'Delete selected data' }).click();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(
    page.getByText('Deleted subjects and topics from this device.'),
  ).toBeVisible();

  expect(await read(page, 'subjects')).toEqual([]);
  expect(await read(page, 'topics')).toEqual([]);
  expect(await read(page, 'sessions')).toMatchObject([
    {
      id: 'x1',
      durationMin: 60,
      subjectId: null,
      topicId: null,
      subjectNameSnapshot: 'Biology',
      topicNameSnapshot: 'Cells',
    },
  ]);
  expect(await read(page, 'exams')).toMatchObject([
    { id: 'e1', subjectId: null, subjectNameSnapshot: 'Biology' },
  ]);

  await page.goto('/sessions');
  await expect(page.getByRole('listitem').filter({ hasText: 'Biology' })).toBeVisible();
});

test('deleting sessions leaves other data and schedules nothing for the account', async ({
  page,
}) => {
  await openWithData(page);
  await expect(page.getByText(/that day's score is replaced/)).toBeVisible();
  await page.getByRole('checkbox', { name: 'Study sessions' }).check();
  await page.getByRole('button', { name: 'Delete selected data' }).click();
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  // The button that was used is disabled again, so the message takes the focus.
  await expect(page.getByText('Deleted study sessions from this device.')).toBeFocused();
  await expect(page.getByText('0 sessions.')).toBeVisible();

  expect(await read(page, 'sessions')).toEqual([]);
  // A leftover entry would later be sent as a day with 0 minutes.
  expect(await read(page, 'syncQueue')).toEqual([]);
  expect(await read(page, 'subjects')).toHaveLength(1);
  expect(await read(page, 'exams')).toHaveLength(1);
});

test('"Everything" empties the device, sends no request and resets settings', async ({
  page,
}) => {
  await openWithData(page);
  await page.getByRole('radio', { name: 'Light' }).check({ force: true });
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);

  await page.getByRole('checkbox', { name: 'Everything' }).check();
  await page.getByRole('button', { name: 'Delete selected data' }).click();
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.url());
  });
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(
    page.getByText('Deleted all study data and settings from this device.'),
  ).toBeVisible();

  for (const store of ['sessions', 'subjects', 'topics', 'exams', 'syncQueue']) {
    expect(await read(page, store), store).toEqual([]);
  }
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  expect(writes).toEqual([]);
});

test('deleting the account with all local data empties the counts below', async ({
  page,
}) => {
  let signedIn = true;
  const me = { id: 'me', username: 'alice', displayName: 'Alice' };
  await page.route(
    (url) => url.pathname.startsWith('/v1/'),
    async (route) => {
      const request = route.request();
      const headers = {
        'Access-Control-Allow-Origin': (await request.headerValue('origin')) ?? '*',
        'Access-Control-Allow-Credentials': 'true',
      };
      const action = `${request.method()} ${new URL(request.url()).pathname}`;
      const reply = (status: number, json?: object) =>
        route.fulfill({ status, headers, ...(json && { json }) });
      if (action === 'GET /v1/auth/csrf') return reply(200, { csrfToken: 'token' });
      if (action === 'POST /v1/sync/summary') {
        return reply(200, { accepted: true, qualifying: false });
      }
      if (action === 'DELETE /v1/users/me') {
        signedIn = false;
        return reply(204);
      }
      return signedIn
        ? reply(200, { user: me })
        : reply(401, { error: { code: 'UNAUTHENTICATED', message: 'Signed out' } });
    },
  );
  await openWithData(page);
  await page.getByRole('button', { name: 'Delete account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('checkbox', { name: /Also delete all study data/ }).check();
  await dialog.getByRole('button', { name: 'Delete account' }).click();
  await expect(
    page.getByText('Your account and all study data on this device are deleted.'),
  ).toBeVisible();
  await expect(page.getByText('0 sessions.')).toBeVisible();
  await expect(page.getByText('0 subjects, 0 topics.')).toBeVisible();
  await expect(page.getByText('0 exams')).toBeVisible();
  expect(await read(page, 'sessions')).toEqual([]);
});

test('blocked storage shows guidance instead of a broken page', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Denied', 'SecurityError');
    };
  });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /not letting StudyQuest store data/ }),
  ).toBeVisible();
  const retry = page.getByRole('button', { name: 'Try again' });
  await retry.click();
  await expect(page.getByText(/did not work yet/)).toBeVisible();
  await expect(retry).toBeFocused();
  await expect(page.getByRole('button', { name: 'Reset local storage' })).toBeHidden();
});

test('a damaged database can be retried, backed up and reset', async ({ page }) => {
  await openWithData(page);
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    const target = window as unknown as { broken: boolean };
    target.broken = true;
    IDBFactory.prototype.open = function (...args) {
      if (target.broken) throw new DOMException('Internal error', 'UnknownError');
      return open.apply(this, args);
    };
  });
  const setBroken = (broken: boolean) =>
    page.evaluate((value) => Object.assign(window, { broken: value }), broken);
  const heading = page.getByRole('heading', { name: /cannot read its data/ });

  await page.goto('/sessions');
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Save a backup' }).click();
  await expect(page.getByText(/no backup was saved/)).toBeVisible();

  await setBroken(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading).toBeHidden();
  await expect(page.getByRole('listitem').filter({ hasText: 'Biology' })).toBeVisible();

  await page.reload();
  await expect(heading).toBeVisible();
  await setBroken(false);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const backup = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(backup.tables.sessions).toEqual(SAMPLE.sessions);

  await page.getByRole('button', { name: 'Reset local storage' }).click();
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Cancel' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Erase and start again' }).click();
  await expect(heading).toBeHidden();
  expect(await read(page, 'sessions')).toEqual([]);
});

test('a full device is reported and the unsaved change is taken back', async ({
  page,
  context,
}) => {
  await page.goto('/settings');
  await expect(page.getByText('0 sessions')).toBeVisible();

  // Chromium enforces this for real. It must precede the first write: once a write
  // succeeds, Chromium trusts the remaining space for a while without checking.
  const cdp = await context.newCDPSession(page);
  const { origin } = new URL(page.url());
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 1 });

  await page.getByRole('radio', { name: 'Light' }).click({ force: true });
  const alert = page.getByRole('alert').filter({ hasText: 'storage is full' });
  await expect(alert).toBeVisible();
  await expect(page.getByText('Your theme could not be saved')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);

  await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  await alert.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('radio', { name: 'Light' }).click({ force: true });
  await expect
    .poll(async () => (await read(page, 'preferences'))[0]?.theme)
    .toBe('light');
  await expect(alert).toBeHidden();
});
