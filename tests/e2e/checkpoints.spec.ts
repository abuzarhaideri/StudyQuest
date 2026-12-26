import { expect, test, type Page } from '@playwright/test';
import { seedSubject } from './helpers/studyDb';

/** Topic checkpoints and subject progress (Requirements 4.5, 4.6, 4.8). */

const LABELS = ['Early-bird', 'Intermediate', 'Revision done', 'Pro'] as const;

const checkpoint = (page: Page, topic: string, label: string) =>
  page.getByRole('region', { name: topic }).getByRole('checkbox', { name: label });
const topicRow = (page: Page, topic: string) =>
  page
    .getByRole('table', { name: 'Topics in Maths' })
    .getByRole('row')
    .filter({ hasText: topic });

/** What the table says about a topic. */
async function expectDone(page: Page, topic: string, done: readonly string[]) {
  for (const label of LABELS) {
    await expect(
      topicRow(page, topic).getByRole('checkbox', { name: `${topic}: ${label}` }),
    ).toBeChecked({ checked: done.includes(label) });
  }
}

const open = (page: Page, topic: string) =>
  topicRow(page, topic).getByRole('link', { name: topic }).click();

async function openSubject(page: Page, topics: string[]) {
  await page.goto('/subjects');
  await expect(page.getByText('No subjects yet')).toBeVisible();
  const { subjectId } = await seedSubject(page, 'Maths', topics);
  await page.goto(`/subjects/detail#${subjectId}`);
}

test('each checkpoint toggles alone, keeps focus, and survives a reload', async ({
  page,
}) => {
  await openSubject(page, ['Algebra', 'Geometry']);
  await expectDone(page, 'Algebra', []);
  await open(page, 'Algebra');

  const on: string[] = [];
  for (const label of LABELS) {
    await checkpoint(page, 'Algebra', label).focus();
    await page.keyboard.press('Space');
    on.push(label);
    await expect(checkpoint(page, 'Algebra', label)).toBeChecked();
    await expectDone(page, 'Algebra', on);
    await expect(checkpoint(page, 'Algebra', label)).toBeFocused();
    await expectDone(page, 'Geometry', []);
  }

  await checkpoint(page, 'Algebra', 'Intermediate').click();
  await expectDone(page, 'Algebra', ['Early-bird', 'Revision done', 'Pro']);
  // The address names the topic, so it is open again after a reload.
  await page.reload();
  await expect(checkpoint(page, 'Algebra', 'Early-bird')).toBeChecked();
  await expect(checkpoint(page, 'Algebra', 'Intermediate')).not.toBeChecked();
  await expectDone(page, 'Algebra', ['Early-bird', 'Revision done', 'Pro']);
  await expectDone(page, 'Geometry', []);
});

test('checkpoints are ticked in the table without opening the topic', async ({
  page,
}) => {
  await openSubject(page, ['Algebra', 'Geometry']);
  const box = topicRow(page, 'Geometry').getByRole('checkbox', { name: /Intermediate/ });
  await box.press('Space');
  await expect(page.getByText('1 of 8 checkpoints done')).toBeVisible();
  await expect(box).toBeFocused();
  await expect(page.getByRole('region', { name: 'Geometry' })).toHaveCount(0);
  await page.reload();
  await expectDone(page, 'Geometry', ['Intermediate']);
  await expectDone(page, 'Algebra', []);
});

test('progress follows the checkpoints here, on Home and in the list', async ({
  page,
}) => {
  await openSubject(page, ['Algebra', 'Geometry']);
  await expect(page.getByText('0m studied, 0 of 8 checkpoints done.')).toBeVisible();

  await open(page, 'Algebra');
  await checkpoint(page, 'Algebra', 'Early-bird').click();
  await expect(page.getByText('1 of 8 checkpoints done')).toBeVisible();
  await open(page, 'Geometry');
  await checkpoint(page, 'Geometry', 'Early-bird').click();
  await checkpoint(page, 'Geometry', 'Pro').click();
  await expect(page.getByText('3 of 8 checkpoints done')).toBeVisible();

  await page.goto('/');
  await expect(page.getByText('0 of 2 finished, 3 of 8 checkpoints')).toBeVisible();
  await page.goto('/subjects');
  await expect(page.getByRole('list', { name: 'Subject list' })).toContainText(
    '2 topics, 38% done',
  );
});

test('a checkpoint that cannot be saved goes back and says so', async ({ page }) => {
  await openSubject(page, ['Algebra']);
  await open(page, 'Algebra');
  await expect(checkpoint(page, 'Algebra', 'Pro')).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });
  await checkpoint(page, 'Algebra', 'Pro').click();
  await expect(
    page.getByRole('region', { name: 'Algebra' }).getByRole('alert'),
  ).toBeVisible();
  await expect(checkpoint(page, 'Algebra', 'Pro')).not.toBeChecked();
});
