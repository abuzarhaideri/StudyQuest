import { expect, test, type Page } from '@playwright/test';
import { putRecord, readStore, seedSubject, sessionRecord } from './helpers/studyDb';

/** Subjects and topics (Requirements 4.1-4.4, 4.7-4.10). */

test.use({ timezoneId: 'UTC', locale: 'en-US' });

const subjectList = (page: Page) => page.getByRole('list', { name: 'Subject list' });
const topicList = (page: Page) => page.getByRole('list', { name: 'Topic list' });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const notice = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text });
const LONG_WORD = 'Donaudampfschifffahrtsgesellschaft'.repeat(3);

async function addSubject(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill(name);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

test('creates a colored subject, rejects duplicates, renames and recolors it', async ({
  page,
}) => {
  await page.goto('/subjects');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill('Biology');
  await page.getByRole('radio', { name: 'Green' }).check({ force: true });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(subjectList(page).getByRole('listitem')).toHaveText(/Biology/);
  expect(await readStore(page, 'subjects')).toMatchObject([
    { name: 'Biology', color: '#22c55e' },
  ]);

  await addSubject(page, 'biology');
  await expect(page.getByText('A subject named "Biology" already exists.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Edit subject Biology' }).click();
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Botany');
  await page.getByRole('radio', { name: 'No color' }).check({ force: true });
  await page.getByRole('button', { name: 'Save subject' }).click();
  await expect(subjectList(page).getByRole('listitem')).toHaveText(/Botany/);
  expect(await readStore(page, 'subjects')).toMatchObject([
    { name: 'Botany', color: null },
  ]);
});

test('manages topics and notes on the detail page, also after a reload', async ({
  page,
}) => {
  await page.goto('/subjects');
  await addSubject(page, 'Chemistry');
  await page.getByRole('link', { name: /Chemistry/ }).click();
  await expect(page).toHaveURL(/\/subjects\/detail#.+/);
  await expect(page.getByRole('heading', { level: 1, name: 'Chemistry' })).toBeVisible();

  await page.getByRole('button', { name: 'Add topic' }).click();
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Acids');
  await page.getByRole('textbox', { name: 'New topic notes' }).fill('pH scale');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(topicList(page).getByRole('listitem')).toContainText('pH scale');

  await page.getByRole('button', { name: 'Edit topic Acids' }).click();
  await page.getByRole('textbox', { name: 'Topic notes' }).fill('titration');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  // The form closes only after the write; until then its text would match as well.
  await expect(page.getByRole('textbox', { name: 'Topic notes' })).toBeHidden();
  await expect(topicList(page)).toContainText('titration');
  await page.reload();
  await expect(topicList(page)).toContainText('titration');
  await expect(topicList(page)).not.toContainText('pH scale');

  await page.getByRole('button', { name: 'Delete topic Acids' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page.getByText('No topics yet.')).toBeVisible();
});

test('an unknown subject id shows a way back instead of an error', async ({ page }) => {
  for (const url of ['/subjects/detail#does-not-exist', '/subjects/detail']) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'Subject not found' })).toBeVisible();
  }
  await page.getByRole('link', { name: 'All subjects' }).click();
  await expect(page).toHaveURL(/\/subjects$/);
});

test('deleting a subject asks by name and keeps its sessions as detached', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Geology', ['Rocks']);
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      subjectId,
      topicId: topicIds[0],
      startedAtUtc: '2024-06-10T09:00:00.000Z',
    }),
  );
  await page.reload();
  await expect(subjectList(page)).toContainText('1 topic, 0% done');

  await page.getByRole('button', { name: 'Delete subject Geology' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Geology');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No subjects yet')).toBeVisible();
  expect(await readStore(page, 'topics')).toEqual([]);

  await page.goto('/sessions');
  await expect(page.getByRole('list', { name: 'Session list' })).toContainText(
    'Geology (deleted) · Rocks (deleted)',
  );
});

test('the subject id never reaches the web host', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => {
    sent.push(`${request.url()} ${request.headers().referer ?? ''}`);
  });
  await page.goto('/subjects');
  await addSubject(page, 'Biology');
  await expect(subjectList(page)).toContainText('Biology');
  await addSubject(page, 'Chemistry');
  await expect(subjectList(page)).toContainText('Chemistry');
  await page.reload();

  for (const name of ['Biology', 'Chemistry']) {
    await page.getByRole('link', { name: new RegExp(name) }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await page.goBack();
    await expect(subjectList(page)).toContainText(name);
  }
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Chemistry' })).toBeVisible();

  const ids = (await readStore(page, 'subjects')).map(({ id }) => String(id));
  expect(ids).toHaveLength(2);
  expect(sent.filter((line) => line.includes('/subjects/detail'))).not.toEqual([]);
  expect(sent.filter((line) => ids.some((id) => line.includes(id)))).toEqual([]);
});

test('another id in the address shows the other subject', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const first = await seedSubject(page, 'Biology');
  const second = await seedSubject(page, 'Chemistry');
  await page.goto(`/subjects/detail#${first.subjectId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Biology' })).toBeVisible();
  await button(page, 'Edit subject name').click();
  await page.goto(`/subjects/detail#${second.subjectId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Chemistry' })).toBeVisible();
});

test('subject forms and deletions keep focus and say what happened', async ({ page }) => {
  await page.goto('/subjects');

  await button(page, 'Add subject').click();
  await expect(page.getByRole('textbox', { name: 'New subject name' })).toBeFocused();
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Add subject')).toBeFocused();

  for (const name of ['Biology', 'Chemistry']) {
    await addSubject(page, name);
    await expect(notice(page, `Added subject "${name}".`)).toBeVisible();
    await expect(button(page, 'Add subject')).toBeFocused();
  }

  await button(page, 'Edit subject Biology').press('Enter');
  await expect(page.getByRole('textbox', { name: 'Subject name' })).toBeFocused();
  await button(page, 'Cancel editing').press('Enter');
  await expect(button(page, 'Edit subject Biology')).toBeFocused();
  await button(page, 'Edit subject Biology').press('Enter');
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Botany');
  await page.keyboard.press('Enter');
  await expect(notice(page, 'Saved subject "Botany".')).toBeVisible();
  await expect(button(page, 'Edit subject Botany')).toBeFocused();

  // The second one is the last row, so the whole list goes with it.
  for (const name of ['Botany', 'Chemistry']) {
    await button(page, `Delete subject ${name}`).press('Enter');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .press('Enter');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(notice(page, `Deleted subject "${name}".`)).toBeFocused();
  }
});

test('topic forms and deletions keep focus and say what happened', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto(`/subjects/detail#${subjectId}`);

  await button(page, 'Edit subject name').press('Enter');
  await button(page, 'Cancel editing').press('Enter');
  await expect(button(page, 'Edit subject name')).toBeFocused();
  await button(page, 'Edit subject name').press('Enter');
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Botany');
  await button(page, 'Save subject name').press('Enter');
  await expect(notice(page, 'Saved subject "Botany".')).toBeVisible();
  await expect(button(page, 'Edit subject name')).toBeFocused();

  await button(page, 'Add topic').press('Enter');
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Add topic')).toBeFocused();
  await button(page, 'Add topic').press('Enter');
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Roots');
  await button(page, 'Add').press('Enter');
  await expect(notice(page, 'Added topic "Roots".')).toBeVisible();
  await expect(button(page, 'Add topic')).toBeFocused();

  await button(page, 'Edit topic Cells').press('Enter');
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Edit topic Cells')).toBeFocused();
  await button(page, 'Edit topic Cells').press('Enter');
  await page.getByRole('textbox', { name: 'Topic name' }).fill('Leaves');
  await button(page, 'Save').press('Enter');
  await expect(notice(page, 'Saved topic "Leaves".')).toBeVisible();
  await expect(button(page, 'Edit topic Leaves')).toBeFocused();

  for (const name of ['Leaves', 'Genes']) {
    await button(page, `Delete topic ${name}`).press('Enter');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Delete', exact: true })
      .press('Enter');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(notice(page, `Deleted topic "${name}".`)).toBeFocused();
  }
});

test('a rejected form keeps focus on its button and ties the error to the field', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  await seedSubject(page, 'Chemistry');
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.reload();

  /** Submits a name that is taken with the button, then checks field and focus. */
  async function expectRejected(field: string, value: string, submit: string) {
    const input = page.getByRole('textbox', { name: field, exact: true });
    await expect(input).toHaveAttribute('aria-invalid', 'false');
    await input.fill(value);
    await button(page, submit).press('Enter');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(/already exists/);
    await expect(button(page, submit)).toBeFocused();
    await expect(button(page, submit)).toBeEnabled();
  }

  await button(page, 'Add subject').click();
  await expectRejected('New subject name', 'Biology', 'Add');
  await button(page, 'Edit subject Biology').click();
  await expectRejected('Subject name', 'Chemistry', 'Save subject');

  await page.goto(`/subjects/detail#${subjectId}`);
  await button(page, 'Edit subject name').click();
  await expectRejected('Subject name', 'Chemistry', 'Save subject name');
  await button(page, 'Add topic').click();
  await expectRejected('New topic name', 'Cells', 'Add');
  await button(page, 'Edit topic Cells').click();
  await expectRejected('Topic name', 'Genes', 'Save');
});

test('form fields have visible labels and edges, also next to each other', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, LONG_WORD, [LONG_WORD]);
  await page.reload();

  // rgb(100, 116, 139), written as the browser computes it.
  const edge = 'color(srgb 0.392157 0.454902 0.545098)';
  /** Clicks each visible label, which must reach its own field, and checks the page. */
  async function expectLabelled(labels: string[]) {
    for (const label of labels) {
      await page.getByText(label, { exact: true }).click();
      const field = page.getByRole('textbox', { name: label, exact: true });
      await expect(field).toBeFocused();
      await expect(field).toHaveCSS('border-top-color', edge);
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  }

  await button(page, `Edit subject ${LONG_WORD}`).click();
  await button(page, 'Add subject').click();
  await expectLabelled(['Subject name', 'New subject name']);

  await page.goto(`/subjects/detail#${subjectId}`);
  await button(page, `Edit topic ${LONG_WORD}`).click();
  await button(page, 'Add topic').click();
  await button(page, 'Edit subject name').click();
  await expectLabelled([
    'Subject name',
    'Topic name',
    'Topic notes (optional)',
    'New topic name',
    'New topic notes (optional)',
  ]);
});

test('primary buttons show a focus ring that stands out from the button', async ({
  page,
}) => {
  await page.goto('/subjects');
  // A 2px gap in the page colour (nearly white), then the ring in the primary colour.
  const ring =
    /^color\(srgb 0\.97\S* 0\.98\S* 0\.98\S*\) 0px 0px 0px 2px, .+ 0px 0px 0px 4px/;
  await button(page, 'Add subject').focus();
  await expect(button(page, 'Add subject')).toHaveCSS('box-shadow', ring);
  await button(page, 'Add subject').press('Enter');
  await button(page, 'Add').focus();
  await expect(button(page, 'Add')).toHaveCSS('box-shadow', ring);
});
