import { expect, test, type Page } from '@playwright/test';
import { putRecord, readStore, seedSubject, sessionRecord } from './helpers/studyDb';

/**
 * Manual sessions (Requirements 3.1-3.8, 4.10). The clock is fixed at
 * Wednesday 12 June 2024, 15:00.
 */

test.use({ timezoneId: 'UTC', locale: 'en-US' });

interface Stored {
  id: string;
  startedAtUtc: string;
  durationMin: number;
  subjectId: string | null;
  topicId: string | null;
  subjectNameSnapshot: string | null;
  topicNameSnapshot: string | null;
  note: string | null;
}

const addForm = (page: Page) => page.getByRole('form', { name: 'Add session' });
const editForm = (page: Page) => page.getByRole('form', { name: 'Edit session' });
const rows = (page: Page) =>
  page.getByRole('group', { name: 'Session list' }).getByRole('listitem');
const days = (page: Page) =>
  page.getByRole('group', { name: 'Session list' }).getByRole('heading');
const stored = (page: Page) => readStore<Stored>(page, 'sessions');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2024-06-12T15:00:00.000Z'));
  await page.goto('/sessions');
  await expect(page.getByText('No sessions yet')).toBeVisible();
});

async function fillTimes(page: Page, date: string, start: string, end: string) {
  const form = addForm(page);
  await form.getByLabel('Date').fill(date);
  await form.getByLabel('Start time').fill(start);
  await form.getByLabel('End time').fill(end);
}

async function openAddForm(page: Page) {
  await page.getByRole('button', { name: 'Add session' }).click();
  await expect(addForm(page).getByLabel('Date')).toBeFocused();
}

const submitAdd = (page: Page) =>
  addForm(page).getByRole('button', { name: 'Add session' }).click();

test('creates, edits and deletes a session with subject, topic and note', async ({
  page,
}) => {
  const maths = await seedSubject(page, 'Maths', ['Algebra']);
  await seedSubject(page, 'Physics', ['Optics']);
  await page.reload();
  await openAddForm(page);
  await fillTimes(page, '2024-06-11', '08:00', '09:00');
  const form = addForm(page);
  await expect(form.getByLabel('Topic')).toBeDisabled();
  await form.getByLabel('Subject').selectOption('Maths');
  await expect(form.getByLabel('Topic').locator('option')).toHaveText([
    'No topic',
    'Algebra',
  ]);
  await form.getByLabel('Topic').selectOption('Algebra');
  await form.getByLabel('Notes').fill('Exercises 1 to 5');
  await submitAdd(page);

  await expect(rows(page)).toHaveCount(1);
  await expect(days(page)).toHaveText('Tue, Jun 11, 2024');
  await expect(rows(page)).toContainText(' 1h');
  await expect(rows(page)).toContainText('Maths · Algebra');
  await expect(rows(page)).toContainText('Exercises 1 to 5');
  expect((await stored(page))[0]).toMatchObject({
    startedAtUtc: '2024-06-11T08:00:00.000Z',
    durationMin: 60,
    subjectId: maths.subjectId,
    topicId: maths.topicIds[0],
    note: 'Exercises 1 to 5',
  });

  await page.getByRole('button', { name: /^Edit session on Tue, Jun 11/ }).click();
  const edit = editForm(page);
  await expect(edit.getByLabel('Topic').locator('option:checked')).toHaveText('Algebra');
  await expect(edit.getByLabel('Notes')).toHaveValue('Exercises 1 to 5');
  await edit.getByLabel('End time').fill('10:00');
  await edit.getByLabel('Subject').selectOption('Physics');
  await edit.getByLabel('Topic').selectOption('Optics');
  await edit.getByLabel('Notes').fill('Lenses');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(rows(page)).toContainText(' 2h');
  await expect(rows(page)).toContainText('Physics · Optics');
  await expect(rows(page)).toContainText('Lenses');
  await expect(rows(page)).not.toContainText('Exercises');

  await page.reload();
  await expect(rows(page)).toContainText('Lenses');

  await page.getByRole('button', { name: /^Delete session on/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: /^Delete session on/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page.getByText('No sessions yet')).toBeVisible();
  expect(await stored(page)).toEqual([]);
});

test('rejects zero duration and future end times', async ({ page }) => {
  await openAddForm(page);
  const end = addForm(page).getByLabel('End time');

  await fillTimes(page, '2024-06-11', '08:00', '08:00');
  await submitAdd(page);
  await expect(
    page.getByText('End time must be different from start time.'),
  ).toBeVisible();
  await expect(end).toHaveAttribute('aria-invalid', 'true');

  await fillTimes(page, '2024-06-12', '14:30', '15:01');
  await submitAdd(page);
  await expect(page.getByText('End time cannot be in the future.')).toBeVisible();

  // Today with an earlier end time means tomorrow, which is the future too.
  await fillTimes(page, '2024-06-12', '14:00', '13:00');
  await submitAdd(page);
  await expect(page.getByText('End time cannot be in the future.')).toBeVisible();
  expect(await stored(page)).toEqual([]);

  await fillTimes(page, '2024-06-12', '14:00', '15:00');
  await submitAdd(page);
  await expect(rows(page)).toHaveCount(1);
});

test('accepts a session across midnight and says so before saving', async ({ page }) => {
  await openAddForm(page);
  await fillTimes(page, '2024-06-10', '23:30', '00:45');
  await expect(addForm(page)).toContainText('Duration: 1h 15m.');
  await expect(addForm(page)).toContainText('Ends the next day, Tue, Jun 11, 2024.');
  await submitAdd(page);
  await expect(days(page)).toContainText('Mon, Jun 10, 2024');
  expect((await stored(page))[0]).toMatchObject({
    startedAtUtc: '2024-06-10T23:30:00.000Z',
    durationMin: 75,
  });
});

test('names the conflicting session when intervals overlap', async ({ page }) => {
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      startedAtUtc: '2024-06-11T08:00:00.000Z',
      subjectNameSnapshot: 'Art',
    }),
  );
  await openAddForm(page);
  await fillTimes(page, '2024-06-11', '08:30', '10:00');
  await submitAdd(page);
  const alert = addForm(page).getByRole('alert');
  await expect(alert).toContainText('overlaps an existing session');
  await expect(alert).toContainText(/Tue, Jun 11, 2024.*08:00.*09:00.*Art/);
  expect(await stored(page)).toHaveLength(1);

  await addForm(page).getByLabel('Start time').fill('09:00');
  await submitAdd(page);
  await expect(rows(page)).toHaveCount(2);
});

test('filters by date range and subject', async ({ page }) => {
  const { subjectId } = await seedSubject(page, 'Maths');
  for (const [day, subject] of [
    ['2024-06-03', null],
    ['2024-06-05', subjectId],
    ['2024-06-07', null],
    ['2024-06-09', subjectId],
  ] as const) {
    await putRecord(
      page,
      'sessions',
      sessionRecord({ startedAtUtc: `${day}T09:00:00.000Z`, subjectId: subject }),
    );
  }
  await page.reload();
  await expect(rows(page)).toHaveCount(4);
  await expect(days(page).first()).toContainText('Jun 9');

  await page.getByLabel('From', { exact: true }).fill('2024-06-05');
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel('To', { exact: true }).fill('2024-06-07');
  await expect(rows(page)).toHaveCount(2);
  await page.getByLabel('Filter by subject').selectOption('Maths');
  await expect(rows(page)).toHaveCount(1);
  await expect(days(page)).toContainText('Jun 5');

  await page.getByLabel('To', { exact: true }).fill('2024-06-04');
  await expect(
    page.getByText('The From date must not be after the To date.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(rows(page)).toHaveCount(4);
  await page.getByLabel('From', { exact: true }).fill('2024-06-10');
  await expect(page.getByText('No sessions match the current filters.')).toBeVisible();
});

test('a detached session keeps its names when edited, until a new subject is picked', async ({
  page,
}) => {
  const { subjectId } = await seedSubject(page, 'Physics');
  await putRecord(
    page,
    'sessions',
    sessionRecord({ subjectNameSnapshot: 'Latin', topicNameSnapshot: 'Verbs' }),
  );
  await page.reload();
  await expect(rows(page)).toContainText('Latin (deleted) · Verbs (deleted)');
  await expect(rows(page).getByText('Detached', { exact: true })).toBeVisible();

  const openEdit = () => page.getByRole('button', { name: /^Edit session on/ }).click();
  const save = () => editForm(page).getByRole('button', { name: 'Save changes' }).click();

  await openEdit();
  await expect(editForm(page).getByLabel('Subject').locator('option:checked')).toHaveText(
    'Latin (deleted)',
  );
  await editForm(page).getByLabel('Notes').fill('Conjugation');
  await save();
  await expect(rows(page)).toContainText('Conjugation');
  expect((await stored(page))[0]).toMatchObject({
    subjectNameSnapshot: 'Latin',
    topicNameSnapshot: 'Verbs',
  });

  await openEdit();
  await editForm(page).getByLabel('Subject').selectOption('Physics');
  await save();
  await expect(rows(page)).toContainText('Physics');
  await expect(rows(page)).not.toContainText('deleted');
  expect((await stored(page))[0]).toMatchObject({
    subjectId,
    subjectNameSnapshot: null,
    topicNameSnapshot: null,
  });
});

test('editing the note of a timer session leaves its exact start untouched', async ({
  page,
}) => {
  // Back to back to the second: rounding the start to 10:03 would overlap.
  await putRecord(
    page,
    'sessions',
    sessionRecord({ startedAtUtc: '2024-06-11T09:33:20.000Z', durationMin: 30 }),
  );
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      id: 'timer-run',
      startedAtUtc: '2024-06-11T10:03:27.000Z',
      durationMin: 30,
      source: 'timer',
    }),
  );
  await page.reload();
  await page.getByRole('button', { name: /^Edit session on .*10:03/ }).click();
  await editForm(page).getByLabel('Notes').fill('Good focus');
  await editForm(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Good focus')).toBeVisible();
  expect((await stored(page)).find((s) => s.id === 'timer-run')).toMatchObject({
    startedAtUtc: '2024-06-11T10:03:27.000Z',
    durationMin: 30,
    note: 'Good focus',
  });
});

const notice = (page: Page, text: string | RegExp) =>
  page.getByRole('status').filter({ hasText: text });

async function seedTwoSessions(page: Page) {
  for (const day of ['2024-06-10', '2024-06-11']) {
    await putRecord(
      page,
      'sessions',
      sessionRecord({ startedAtUtc: `${day}T08:00:00.000Z` }),
    );
  }
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
}

test('the add form and an edit form can be open together without sharing labels', async ({
  page,
}) => {
  await seedTwoSessions(page);
  await openAddForm(page);
  await page.getByRole('button', { name: /^Edit session on Tue, Jun 11/ }).click();
  await expect(editForm(page).getByLabel('Date')).toBeFocused();

  for (const form of [addForm(page), editForm(page)]) {
    for (const label of ['Date', 'Start time', 'End time', 'Subject', 'Topic', 'Notes']) {
      await expect(form.getByLabel(label)).toHaveCount(1);
    }
  }
  await editForm(page).getByText('End time', { exact: true }).click();
  await expect(editForm(page).getByLabel('End time')).toBeFocused();

  const ids = await page
    .locator('[id]')
    .evaluateAll((elements) => elements.map(({ id }) => id));
  expect(new Set(ids).size).toBe(ids.length);
});

test('closing a form returns focus to the button that opened it', async ({ page }) => {
  await seedTwoSessions(page);
  const add = page.getByRole('button', { name: 'Add session' });
  await openAddForm(page);
  await addForm(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(add).toBeFocused();

  await openAddForm(page);
  await fillTimes(page, '2024-06-12', '09:00', '10:00');
  await submitAdd(page);
  await expect(notice(page, 'Added session on Wed, Jun 12, 2024, 09:00')).toBeVisible();
  await expect(add).toBeFocused();

  const edit = page.getByRole('button', { name: /^Edit session on Mon, Jun 10/ });
  // Twice, because the same message has to be announced again.
  for (const note of ['First', 'Second']) {
    await edit.click();
    await editForm(page).getByLabel('Notes').fill(note);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(rows(page).filter({ hasText: note })).toHaveCount(1);
    await expect(notice(page, 'Saved session on Mon, Jun 10, 2024, 08:00')).toBeVisible();
    await expect(edit).toBeFocused();
  }
});

test('deleting moves focus to a message that names the session', async ({ page }) => {
  await seedTwoSessions(page);
  for (const day of ['Tue, Jun 11, 2024', 'Mon, Jun 10, 2024']) {
    await page.getByRole('button', { name: `Delete session on ${day}` }).click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(notice(page, `Deleted session on ${day}, 08:00`)).toBeFocused();
  }
  await expect(page.getByText('No sessions yet')).toBeVisible();
});

test('a failed deletion is reported and leaves focus on its button', async ({ page }) => {
  await seedTwoSessions(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.delete = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });
  const remove = page.getByRole('button', { name: /^Delete session on Mon/ });
  await remove.click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
  await expect(remove).toBeFocused();
  await expect(rows(page)).toHaveCount(2);
});

test('a rejected session leaves focus on the submit button', async ({ page }) => {
  await seedTwoSessions(page);
  await openAddForm(page);
  await fillTimes(page, '2024-06-11', '08:30', '10:00');
  await addForm(page).getByRole('button', { name: 'Add session' }).focus();
  await page.keyboard.press('Enter');
  await expect(addForm(page).getByRole('alert')).toContainText('overlaps');
  await expect(addForm(page).getByRole('button', { name: 'Add session' })).toBeFocused();
});

test('fields and focused buttons stand out from the page', async ({ page }) => {
  const add = page.getByRole('button', { name: 'Add session' });
  await add.focus();
  // A gap between the button and its ring, which has the button's own colour.
  await expect(add).toHaveCSS('box-shadow', /0px 0px 0px 2px.*0px 0px 0px 4px/);
  await openAddForm(page);
  const fields = page.locator('main').locator('input, select, textarea');
  await expect(fields).toHaveCount(9);
  for (const field of await fields.all()) {
    await expect(field).toHaveCSS('border-top-color', /104,? 108,? 116|0\.407\d* 0\.423/);
  }
});

test('the form fits 320 px, with the times below each other', async ({ page }) => {
  const word =
    'Rindfleischetikettierungsueberwachungsaufgabenuebertragungsgesetz_Kurs_2024_Teil_1';
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      startedAtUtc: '2024-06-11T08:00:00.000Z',
      subjectNameSnapshot: word,
    }),
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.reload();
  await openAddForm(page);
  const start = await addForm(page).getByLabel('Start time').boundingBox();
  const end = await addForm(page).getByLabel('End time').boundingBox();
  expect(end!.y).toBeGreaterThan(start!.y + start!.height);
  expect(start!.width).toBeGreaterThan(200);

  await fillTimes(page, '2024-06-11', '08:30', '10:00');
  await submitAdd(page);
  await expect(addForm(page).getByRole('alert')).toContainText(word);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test.describe('in a browser that is not set to English', () => {
  test.use({ locale: 'de-DE' });

  test('dates are English and times follow the 24-hour clock', async ({ page }) => {
    await seedTwoSessions(page);
    await expect(days(page).first()).toContainText('Tue, Jun 11, 2024');
    await expect(rows(page).first()).toContainText(/08:00 – 09:00 1h/);
    await openAddForm(page);
    await fillTimes(page, '2024-06-11', '08:30', '10:00');
    await submitAdd(page);
    await expect(addForm(page).getByRole('alert')).toContainText(
      'Tue, Jun 11, 2024, 08:00 to 09:00 (no subject)',
    );
  });
});

test('days show the same study time as the rest of the app', async ({ page }) => {
  const { subjectId } = await seedSubject(page, 'Biology');
  for (const record of [
    { startedAtUtc: '2024-06-11T10:00:00.000Z', durationMin: 300, subjectId },
    { startedAtUtc: '2024-06-11T23:00:00.000Z', durationMin: 120 },
    { startedAtUtc: '2024-06-12T09:00:00.000Z', durationMin: 60, subjectId },
  ]) {
    await putRecord(page, 'sessions', sessionRecord(record));
  }
  await page.reload();
  const card = (day: string) => page.getByRole('region', { name: day });
  // One hour of the late session is after midnight.
  await expect(card('Tue, Jun 11, 2024')).toContainText(/^Tue, Jun 11, 20246h/);
  await expect(card('Wed, Jun 12, 2024')).toContainText(/^Wed, Jun 12, 20242h/);
  await expect(rows(page).filter({ hasText: 'next day' })).toHaveCount(1);

  await page.getByLabel('Filter by subject').selectOption('Biology');
  await expect(card('Tue, Jun 11, 2024')).toContainText(/^Tue, Jun 11, 20245h/);
  await expect(card('Wed, Jun 12, 2024')).toContainText(/^Wed, Jun 12, 20241h/);
});
