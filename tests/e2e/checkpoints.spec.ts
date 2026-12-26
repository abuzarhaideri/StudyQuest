import { expect, test, type Page } from '@playwright/test';
import { seedSubject } from './helpers/studyDb';

/** Topic checkpoints and subject progress (Requirements 4.5, 4.6, 4.8). */

const LABELS = ['Early-bird', 'Intermediate', 'Revision done', 'Pro'] as const;

const topicRow = (page: Page, topic: string) =>
  page
    .getByRole('list', { name: 'Topic list' })
    .getByRole('listitem')
    .filter({ hasText: topic });
const checkpoint = (page: Page, topic: string, label: string) =>
  topicRow(page, topic).getByRole('button', { name: new RegExp(`^${label} `) });

async function expectPressed(page: Page, topic: string, pressed: readonly string[]) {
  for (const label of LABELS) {
    await expect(checkpoint(page, topic, label)).toHaveAttribute(
      'aria-pressed',
      String(pressed.includes(label)),
    );
  }
}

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
  await expectPressed(page, 'Algebra', []);

  const on: string[] = [];
  for (const label of LABELS) {
    await checkpoint(page, 'Algebra', label).focus();
    await page.keyboard.press('Enter');
    on.push(label);
    await expectPressed(page, 'Algebra', on);
    await expect(checkpoint(page, 'Algebra', label)).toBeFocused();
    await expectPressed(page, 'Geometry', []);
  }

  await checkpoint(page, 'Algebra', 'Intermediate').click();
  await expectPressed(page, 'Algebra', ['Early-bird', 'Revision done', 'Pro']);
  await page.reload();
  await expectPressed(page, 'Algebra', ['Early-bird', 'Revision done', 'Pro']);
  await expectPressed(page, 'Geometry', []);
});

test('progress follows the toggles, per checkpoint and overall', async ({ page }) => {
  await openSubject(page, ['Algebra', 'Geometry']);
  const progress = page.getByRole('progressbar', { name: 'Overall topic completion' });
  const perCheckpoint = page.getByRole('list', { name: 'Topics done per checkpoint' });
  await expect(progress).toHaveAttribute('aria-valuenow', '0');

  await checkpoint(page, 'Algebra', 'Early-bird').click();
  await checkpoint(page, 'Geometry', 'Early-bird').click();
  await checkpoint(page, 'Geometry', 'Pro').click();
  await expect(progress).toHaveAttribute('aria-valuenow', '38'); // 3 of 8
  await expect(perCheckpoint.getByRole('listitem')).toHaveText([
    '2/2 Early-bird',
    '0/2 Intermediate',
    '0/2 Revision done',
    '1/2 Pro',
  ]);

  await page.goto('/subjects');
  await expect(page.getByRole('list', { name: 'Subject list' })).toContainText(
    '2 topics, 38% done',
  );
});
