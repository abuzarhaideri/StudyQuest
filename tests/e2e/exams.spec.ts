import { expect, test, type Page } from '@playwright/test';
import { putRecord, readStore, seedSubject } from './helpers/studyDb';

/**
 * Exams (Requirements 6.1-6.5), on a controlled clock in a timezone where the
 * local day differs from the UTC day.
 */

test.use({ timezoneId: 'America/New_York', locale: 'en-US' });

// 12 June 2024, 23:50 in New York; already 13 June in UTC.
const LATE_EVENING = new Date('2024-06-13T03:50:00.000Z');

const upcoming = (page: Page) => page.getByRole('list', { name: 'Upcoming exams' });
const past = (page: Page) => page.getByRole('list', { name: 'Past exams' });

function exam(id: string, title: string, examDateLocal: string, extra = {}) {
  return {
    id,
    title,
    examDateLocal,
    subjectId: null,
    subjectNameSnapshot: null,
    note: null,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...extra,
  };
}

async function openExams(page: Page) {
  await page.goto('/exams');
  await expect(page.getByText('No upcoming exams.')).toBeVisible();
}

test('creates, edits and deletes an exam with a subject', async ({ page }) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await openExams(page);
  await seedSubject(page, 'Maths');
  await page.reload();

  await page.getByRole('button', { name: 'Add exam' }).click();
  const form = page.getByRole('form', { name: 'Add exam' });
  await form.getByLabel('Exam name').fill('Final');
  await form.getByLabel('Exam date').fill('2024-06-26');
  await form.getByLabel('Subject').selectOption('Maths');
  await form.getByLabel('Notes').fill('Room 4');
  await form.getByRole('button', { name: 'Add exam' }).click();
  await expect(upcoming(page).getByRole('listitem')).toHaveText(
    /Final.*Jun 26, 2024.*14 days left.*Maths.*Room 4/,
  );

  await page.getByRole('button', { name: 'Edit exam Final' }).click();
  const edit = page.getByRole('form', { name: 'Edit exam' });
  await edit.getByLabel('Exam name').fill('Final (moved)');
  await edit.getByLabel('Exam date').fill('2024-06-13');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(upcoming(page).getByRole('listitem')).toHaveText(
    /Final \(moved\).*1 day left.*Maths/,
  );

  await page.getByRole('button', { name: 'Delete exam Final (moved)' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete', exact: true })
    .click();
  await expect(page.getByText('No upcoming exams.')).toBeVisible();
  expect(await readStore(page, 'exams')).toEqual([]);
});

test('rejects today, past and missing dates for a new exam', async ({ page }) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await openExams(page);
  await page.getByRole('button', { name: 'Add exam' }).click();
  const form = page.getByRole('form', { name: 'Add exam' });
  const submit = form.getByRole('button', { name: 'Add exam' });

  await submit.click();
  await expect(form.getByText('Exam name is required.')).toBeVisible();
  await expect(form.getByText('Enter a valid exam date.')).toBeVisible();

  await form.getByLabel('Exam name').fill('Quiz');
  for (const date of ['2024-06-12', '2024-06-01']) {
    await form.getByLabel('Exam date').fill(date);
    await submit.click();
    await expect(form.getByText('Exam date must be in the future.')).toBeVisible();
  }
  expect(await readStore(page, 'exams')).toEqual([]);

  await form.getByLabel('Exam date').fill('2024-06-13');
  await submit.click();
  await expect(upcoming(page)).toContainText('1 day left');
});

test('a past exam can be edited without a future date and keeps its deleted subject', async ({
  page,
}) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await openExams(page);
  await putRecord(
    page,
    'exams',
    exam('old', 'Old quiz', '2024-05-01', { subjectNameSnapshot: 'Latin' }),
  );
  await page.reload();
  await expect(past(page)).toContainText('Latin (deleted)');
  await page.getByRole('button', { name: 'Edit exam Old quiz' }).click();
  await page.getByLabel('Notes').fill('Grade: A');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(past(page)).toContainText('Grade: A');
  await expect(past(page)).toContainText('Latin (deleted)');
});

test('an exam moves to past at local midnight while the page stays open', async ({
  page,
}) => {
  await page.clock.install({ time: LATE_EVENING });
  await openExams(page);
  await putRecord(page, 'exams', exam('soon', 'Orals', '2024-06-13'));
  await page.reload();
  await expect(upcoming(page)).toContainText('Orals');
  await expect(upcoming(page)).toContainText('1 day left');

  await page.clock.fastForward('10:01');
  await expect(past(page)).toContainText('Orals');
  await expect(past(page)).toContainText('Today');
  await expect(page.getByText('No upcoming exams.')).toBeVisible();
});

const notice = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text });

test('focus returns to the opener after a form and to a message after deleting', async ({
  page,
}) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await openExams(page);
  await putRecord(page, 'exams', exam('a', 'Algebra', '2024-06-20'));
  await putRecord(page, 'exams', exam('b', 'Botany', '2024-06-21'));
  await page.reload();

  const add = page.getByRole('button', { name: 'Add exam' });
  await add.click();
  await expect(page.getByLabel('Exam name')).toBeFocused();
  await page.getByRole('button', { name: 'Cancel' }).last().click();
  await expect(add).toBeFocused();

  const edit = page.getByRole('button', { name: 'Edit exam Botany' });
  await edit.click();
  await page.getByLabel('Notes').fill('Room 2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(notice(page, 'Saved exam "Botany".')).toBeVisible();
  await expect(edit).toBeFocused();

  for (const title of ['Algebra', 'Botany']) {
    await page.getByRole('button', { name: `Delete exam ${title}` }).click();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(notice(page, `Deleted exam "${title}".`)).toBeFocused();
  }
  await expect(page.getByText('No upcoming exams.')).toBeVisible();
});

test('closing the form leads back to an exam far down the list', async ({ page }) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await page.setViewportSize({ width: 360, height: 740 });
  await openExams(page);
  for (let i = 10; i < 22; i++) {
    await putRecord(page, 'exams', exam(`e${i}`, `Exam ${i}`, `2024-07-${i}`));
  }
  await page.reload();
  const edit = page.getByRole('button', { name: 'Edit exam Exam 21' });
  for (const close of ['Save changes', 'Cancel']) {
    await edit.click();
    await expect(page.getByLabel('Exam name')).toBeInViewport();
    await page.getByRole('button', { name: close }).last().click();
    await expect(edit).toBeFocused();
    await expect(edit).toBeInViewport();
  }
});

test('a long subject name without spaces stays inside its card', async ({ page }) => {
  await page.clock.setFixedTime(LATE_EVENING);
  await openExams(page);
  const word =
    'Rindfleischetikettierungsueberwachungsaufgabenuebertragungsgesetz_Kurs_2024_Teil_1';
  await putRecord(
    page,
    'exams',
    exam('long', word, '2024-06-20', { subjectNameSnapshot: word }),
  );
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.reload();
    await expect(upcoming(page)).toContainText(`${word} (deleted)`);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});

test.describe('in a browser with another calendar', () => {
  test.use({ locale: 'th-TH' });

  test('exams and dashboard show the same English date', async ({ page }) => {
    await page.clock.setFixedTime(LATE_EVENING);
    await openExams(page);
    await putRecord(page, 'exams', exam('final', 'Final', '2024-06-26'));
    await page.reload();
    await expect(upcoming(page)).toContainText('Wed, Jun 26, 2024');
    await page.goto('/');
    await expect(page.getByText('Wed, Jun 26, 2024, in 14 days')).toBeVisible();
  });
});
