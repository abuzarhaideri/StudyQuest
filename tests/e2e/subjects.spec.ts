import { expect, test, type Page } from '@playwright/test';
import { putRecord, readStore, seedSubject, sessionRecord } from './helpers/studyDb';

/** Subjects and topics (Requirements 4.1-4.4, 4.7-4.10). */

test.use({ timezoneId: 'UTC', locale: 'en-US' });

const subjectList = (page: Page) => page.getByRole('list', { name: 'Subject list' });
const topicTable = (page: Page) => page.getByRole('table', { name: /^Topics in/ });
const openTopic = (page: Page, name: string) =>
  topicTable(page).getByRole('link', { name }).press('Enter');
const topicPanel = (page: Page, name: string) => page.getByRole('region', { name });
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const notice = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text });
const LONG_WORD = 'Donaudampfschifffahrtsgesellschaft'.repeat(3);

async function addSubject(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill(name);
  await page.getByRole('button', { name: 'Add subject' }).click();
}

test('creates a colored subject, rejects duplicates, renames and recolors it', async ({
  page,
}) => {
  await page.goto('/subjects');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill('Biology');
  await page.getByRole('radio', { name: 'Green' }).check({ force: true });
  await page.getByRole('button', { name: 'Add subject' }).click();
  await expect(subjectList(page).getByRole('listitem')).toHaveText(/Biology/);
  expect(await readStore(page, 'subjects')).toMatchObject([
    { name: 'Biology', color: '#5f9f5b' },
  ]);

  await addSubject(page, 'biology');
  await expect(page.getByText('A subject named "Biology" already exists.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Edit subject Biology' }).click();
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Botany');
  await page.getByRole('radio', { name: 'Automatic' }).check({ force: true });
  await page.getByRole('button', { name: 'Save changes' }).click();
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
  await page.getByRole('button', { name: 'Add topic' }).click();
  await openTopic(page, 'Acids');
  await expect(topicPanel(page, 'Acids')).toContainText('pH scale');

  await page.getByRole('button', { name: 'Edit topic Acids' }).click();
  await page.getByRole('textbox', { name: 'Topic notes' }).fill('titration');
  await page.getByRole('button', { name: 'Save changes' }).click();
  // The form closes only after the write; until then its text would match as well.
  await expect(page.getByRole('textbox', { name: 'Topic notes' })).toBeHidden();
  await expect(topicPanel(page, 'Acids')).toContainText('titration');
  await page.reload();
  await expect(topicPanel(page, 'Acids')).toContainText('titration');
  await expect(topicPanel(page, 'Acids')).not.toContainText('pH scale');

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
  await page.getByRole('link', { name: 'Go to all topics' }).click();
  await expect(page).toHaveURL('/');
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
  await expect(page.getByRole('group', { name: 'Session list' })).toContainText(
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

test('Back closes an open topic, and the address opens it again', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto('/');
  await page.getByRole('link', { name: 'Open Biology' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Biology' })).toBeVisible();
  await openTopic(page, 'Cells');
  await expect(topicPanel(page, 'Cells')).toBeVisible();
  await openTopic(page, 'Genes');
  await expect(topicPanel(page, 'Genes')).toBeVisible();
  await expect(topicPanel(page, 'Cells')).toHaveCount(0);

  await page.goBack();
  await expect(topicPanel(page, 'Cells')).toBeVisible();
  await page.goBack();
  await expect(topicPanel(page, 'Cells')).toHaveCount(0);
  await expect(topicTable(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/');

  await page.goto(`/subjects/detail#${subjectId}/${topicIds[1]}`);
  await expect(topicPanel(page, 'Genes')).toBeVisible();
});

test('the path marks the topic to go on with and takes it to the timer', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto(`/subjects/detail#${subjectId}`);
  const path = page.getByRole('region', { name: 'Path' });
  await expect(path.getByRole('listitem').first()).toContainText('Next');
  for (const label of ['Early-bird', 'Intermediate', 'Revision done', 'Pro']) {
    await page.getByRole('checkbox', { name: `Cells: ${label}` }).press('Space');
  }
  await expect(path.getByRole('listitem').first()).toContainText('finished');
  await expect(path.getByRole('listitem').last()).toContainText('Next');

  await path.getByRole('link', { name: /Cells/ }).press('Enter');
  await expect(topicPanel(page, 'Cells')).toBeVisible();
  // The open topic has its own button.
  await expect(path.getByRole('link', { name: 'Study next topic' })).toHaveCount(0);
  await page.goBack();
  await expect(path.getByRole('link', { name: /Cells/ })).toBeFocused();
  // One main button at a time: with a form open it is the form's.
  await button(page, 'Add topic').click();
  await expect(path.getByRole('link', { name: 'Study next topic' })).toHaveCount(0);
  await button(page, 'Cancel').click();
  await path.getByRole('link', { name: 'Study next topic' }).click();
  await expect(page.getByLabel('What to study')).toHaveValue(
    `${subjectId}/${topicIds[1]}`,
  );
});

test('a long path shows the part around the next topic, and all of it on request', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const names = Array.from({ length: 15 }, (_, i) => `Chapter ${i + 1}`);
  const { subjectId } = await seedSubject(page, 'Biology', names);
  await page.goto(`/subjects/detail#${subjectId}`);
  const steps = page.getByRole('region', { name: 'Path' }).getByRole('listitem');
  await expect(steps).toHaveCount(12);
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(steps).toHaveCount(6);
  await button(page, 'Show all 15 topics').click();
  await expect(steps).toHaveCount(15);
  await button(page, 'Show less').click();
  await expect(steps).toHaveCount(6);
});

test('on a phone an open topic takes the place of the list', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto(`/subjects/detail#${subjectId}`);
  const list = page.getByRole('list', { name: 'Topics in Biology' });
  await list.getByRole('link', { name: 'Cells' }).press('Enter');
  await expect(topicPanel(page, 'Cells')).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cells' })).toBeFocused();
  await button(page, 'All topics').press('Enter');
  await expect(list.getByRole('link', { name: 'Cells' })).toBeFocused();
});

test('another id in the address shows the other subject', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const first = await seedSubject(page, 'Biology');
  const second = await seedSubject(page, 'Chemistry');
  await page.goto(`/subjects/detail#${first.subjectId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Biology' })).toBeVisible();
  await button(page, 'Edit subject').click();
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
  await button(page, 'Cancel').press('Enter');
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

  await button(page, 'Edit subject').press('Enter');
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Edit subject')).toBeFocused();
  await button(page, 'Edit subject').press('Enter');
  await page.getByRole('textbox', { name: 'Subject name' }).fill('Botany');
  await button(page, 'Save changes').press('Enter');
  await expect(notice(page, 'Saved subject "Botany".')).toBeVisible();
  await expect(button(page, 'Edit subject')).toBeFocused();

  await button(page, 'Add topic').press('Enter');
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Add topic')).toBeFocused();
  await button(page, 'Add topic').press('Enter');
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Roots');
  await button(page, 'Add topic').press('Enter');
  await expect(notice(page, 'Added topic "Roots".')).toBeVisible();
  await expect(button(page, 'Add topic')).toBeFocused();

  await openTopic(page, 'Cells');
  await expect(page.getByRole('heading', { name: 'Cells' })).toBeFocused();
  await button(page, 'All topics').press('Enter');
  await expect(topicTable(page).getByRole('link', { name: 'Cells' })).toBeFocused();
  await openTopic(page, 'Cells');

  await button(page, 'Edit topic Cells').press('Enter');
  await button(page, 'Cancel').press('Enter');
  await expect(button(page, 'Edit topic Cells')).toBeFocused();
  await button(page, 'Edit topic Cells').press('Enter');
  await page.getByRole('textbox', { name: 'Topic name' }).fill('Leaves');
  await button(page, 'Save changes').press('Enter');
  await expect(notice(page, 'Saved topic "Leaves".')).toBeVisible();
  await expect(button(page, 'Edit topic Leaves')).toBeFocused();

  for (const name of ['Leaves', 'Genes']) {
    await openTopic(page, name);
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
  await expectRejected('New subject name', 'Biology', 'Add subject');
  await button(page, 'Edit subject Biology').click();
  await expectRejected('Subject name', 'Chemistry', 'Save changes');

  await page.goto(`/subjects/detail#${subjectId}`);
  await button(page, 'Edit subject').click();
  await expectRejected('Subject name', 'Chemistry', 'Save changes');
  await button(page, 'Cancel').click();
  await button(page, 'Add topic').click();
  await expectRejected('New topic name', 'Cells', 'Add topic');
  await button(page, 'Cancel').click();
  await openTopic(page, 'Cells');
  await button(page, 'Edit topic Cells').click();
  await expectRejected('Topic name', 'Genes', 'Save changes');
});

test('unsaved changes of a topic are still there after opening another one', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto(`/subjects/detail#${subjectId}`);
  const notes = page.getByRole('textbox', { name: 'Topic notes' });

  await openTopic(page, 'Cells');
  await button(page, 'Edit topic Cells').click();
  await notes.fill('Half a sentence');
  await openTopic(page, 'Genes');
  await expect(notes).toBeHidden();
  await openTopic(page, 'Cells');
  await expect(notes).toHaveValue('Half a sentence');

  await button(page, 'Cancel').click();
  await openTopic(page, 'Genes');
  await openTopic(page, 'Cells');
  await expect(button(page, 'Edit topic Cells')).toBeVisible();
  await button(page, 'Edit topic Cells').click();
  await expect(notes).toHaveValue('');
});

test('form fields have visible labels and edges, also next to each other', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, LONG_WORD, [LONG_WORD]);
  await page.reload();

  // rgb(104, 108, 116), written as the browser computes it.
  const edge = 'color(srgb 0.407843 0.423529 0.454902)';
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
  await button(page, 'Edit subject').click();
  await expectLabelled(['Subject name']);
  await button(page, 'Cancel').click();
  await button(page, 'Add topic').click();
  await expectLabelled(['New topic name', 'New topic notes (optional)']);
  await button(page, 'Cancel').click();
  await page
    .getByRole('list', { name: /^Topics in/ })
    .getByRole('link')
    .click();
  await button(page, `Edit topic ${LONG_WORD}`).click();
  await expectLabelled(['Topic name', 'Topic notes (optional)']);
});

test('primary buttons show a focus ring that stands out from the button', async ({
  page,
}) => {
  await page.goto('/subjects');
  // A 2px gap in the page colour, then the ring in the primary colour.
  const ring =
    /^color\(srgb 0\.031\S* 0\.035\S* 0\.039\S*\) 0px 0px 0px 2px, .+ 0px 0px 0px 4px/;
  await button(page, 'Add subject').focus();
  await expect(button(page, 'Add subject')).toHaveCSS('box-shadow', ring);
  await button(page, 'Add subject').press('Enter');
  // With the form open this is its own button.
  await expect(page.getByRole('form', { name: 'Add subject' })).toBeVisible();
  await button(page, 'Add subject').focus();
  await expect(button(page, 'Add subject')).toHaveCSS('box-shadow', ring);
});

test('the skip link keeps the open topic', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Biology', ['Cells']);
  const address = `${subjectId}/${topicIds[0]}`;
  for (const path of ['/subjects/detail', '/focus']) {
    await page.goto(`${path}#${address}`);
    await expect(page.getByText('Cells').first()).toBeAttached();
    await page.getByRole('link', { name: 'Skip to main content' }).press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page).toHaveURL(`${path}#${address}`);
  }
  await expect(page.getByLabel('What to study')).toHaveValue(address);
});

test('an open subject page follows changes made in another tab', async ({
  context,
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Biology', ['Cells']);
  const address = `/subjects/detail#${subjectId}/${topicIds[0]}`;
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto(address);
    await expect(topicPanel(tab, 'Cells')).toContainText('Not studied yet');
  }
  const pro = (tab: Page) =>
    topicPanel(tab, 'Cells').getByRole('checkbox', { name: 'Pro' });
  await pro(other).check();
  await expect(pro(page)).toBeChecked();

  await other.goto('/sessions');
  await button(other, 'Add session').click();
  const form = other.getByRole('form', { name: 'Add session' });
  await form.getByLabel('Date').fill('2024-06-10');
  await form.getByLabel('Subject').selectOption({ label: 'Biology' });
  await form.getByLabel('Topic').selectOption({ label: 'Cells' });
  await form.getByRole('button', { name: 'Add session' }).click();
  await expect(topicPanel(page, 'Cells')).toContainText('1h, last studied Jun 10, 2024');
});

test('a message about one topic does not follow to another', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  await page.goto(`/subjects/detail#${subjectId}`);
  await openTopic(page, 'Cells');
  await button(page, 'Edit topic Cells').click();
  await button(page, 'Save changes').click();
  await expect(notice(page, 'Saved topic "Cells".')).toBeVisible();
  await openTopic(page, 'Genes');
  await expect(topicPanel(page, 'Genes')).toBeVisible();
  await expect(notice(page, 'Saved topic')).toHaveCount(0);
  await page.goBack();
  await expect(topicPanel(page, 'Cells')).toBeVisible();
  await expect(notice(page, 'Saved topic')).toHaveCount(0);

  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });
  await topicPanel(page, 'Cells').getByRole('checkbox', { name: 'Pro' }).click();
  await expect(topicPanel(page, 'Cells').getByRole('alert')).toBeVisible();
  await openTopic(page, 'Genes');
  await expect(topicPanel(page, 'Genes')).toBeVisible();
  await expect(topicPanel(page, 'Genes').getByRole('alert')).toHaveCount(0);
});

test('switching subjects moves focus along, and opening the same one adds no step', async ({
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  await seedSubject(page, 'Biology', ['Cells']);
  await seedSubject(page, 'Chemistry');
  await page.goto('/');
  const pill = (name: string) =>
    page.getByRole('navigation', { name: 'Subjects' }).getByRole('link', { name });
  const heading = (name: string) => page.getByRole('heading', { level: 1, name });
  await page.getByRole('link', { name: 'Open Biology' }).press('Enter');
  await expect(heading('Biology')).toBeVisible();
  await pill('Biology').press('Enter');
  await openTopic(page, 'Cells');
  await openTopic(page, 'Cells');
  await pill('Chemistry').press('Enter');
  await expect(heading('Chemistry')).toBeFocused();

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Cells' })).toBeFocused();
  await page.goBack();
  await expect(topicPanel(page, 'Cells')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL('/');
});

test('deleting a topic that another tab deleted first ends the same way', async ({
  context,
  page,
}) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId, topicIds } = await seedSubject(page, 'Biology', ['Cells', 'Genes']);
  const other = await context.newPage();
  const confirm = (tab: Page) =>
    tab.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true });
  for (const tab of [page, other]) {
    await tab.goto(`/subjects/detail#${subjectId}/${topicIds[0]}`);
    await button(tab, 'Delete topic Cells').click();
    await expect(confirm(tab)).toBeVisible();
  }
  for (const tab of [other, page]) {
    await confirm(tab).click();
    await expect(tab.getByRole('dialog')).toBeHidden();
    await expect(notice(tab, 'Deleted topic "Cells".')).toBeFocused();
    await expect(tab).toHaveURL(`/subjects/detail#${subjectId}`);
  }
});

test('a topic opened far down a long list appears beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const names = Array.from({ length: 40 }, (_, i) => `Topic ${i + 10}`);
  const { subjectId } = await seedSubject(page, 'Biology', names);
  await page.goto(`/subjects/detail#${subjectId}`);
  const link = topicTable(page).getByRole('link', { name: 'Topic 45' });
  await link.click();
  await expect(page.getByRole('heading', { name: 'Topic 45' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Topic 45' })).toBeInViewport();
  await expect(link).toBeInViewport();

  // Long notes scroll inside the panel, so its buttons and messages stay in reach.
  await button(page, 'Edit topic Topic 45').click();
  await page.getByRole('textbox', { name: 'Topic notes' }).fill('Line\n'.repeat(60));
  await button(page, 'Save changes').click();
  await expect(notice(page, 'Saved topic "Topic 45".')).toBeInViewport();
  const top = await page.evaluate(() => window.scrollY);
  const remove = button(page, 'Delete topic Topic 45');
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(top);
});

test('a confirmation opens in the middle of the window', async ({ page }) => {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Biology', ['Cells']);
  await page.goto(`/subjects/detail#${subjectId}`);
  await openTopic(page, 'Cells');
  await button(page, 'Delete topic Cells').click();
  const box = await page.getByRole('dialog').boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - height / 2)).toBeLessThan(2);
});
