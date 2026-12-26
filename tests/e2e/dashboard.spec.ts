/** Dashboard with known local data (Requirements 2.1-2.6, 8.2-8.5, 13.x). */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { NOW, TIMEZONE, exam, openWith, session, store } from './helpers/studyData';

test.use({ timezoneId: TIMEZONE, locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

const stat = (page: Page, label: string) =>
  page.locator('dl').filter({ has: page.getByText(label, { exact: true }) });

/** March 3-10 qualified (8 days), today has 1h 30m so far. */
function eightDayStreak() {
  const days = Array.from({ length: 8 }, (_, i) =>
    session(`2026-03-${String(3 + i).padStart(2, '0')}T16:00:00Z`, 360),
  );
  return [...days, session('2026-03-11T14:00:00Z', 90)];
}

async function rows(page: Page): Promise<string[]> {
  await page.getByText('Show as table').click();
  await expect(page.getByRole('table')).toBeVisible();
  return page.getByRole('table').locator('tbody tr').allInnerTexts();
}

test('explains how to start when nothing was recorded yet', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/studyquest/i);
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start the focus timer' })).toHaveAttribute(
    'href',
    '/focus',
  );
  await expect(
    page.getByRole('link', { name: 'Add your first session' }),
  ).toHaveAttribute('href', '/sessions');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('shows an upcoming exam even without sessions', async ({ page }) => {
  await openWith(page, '/', { exams: [exam('Biology final', '2026-03-13')] });
  await expect(page.getByText('Biology final')).toBeVisible();
  await expect(page.getByText('Fri, Mar 13, 2026, in 2 days')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();
});

test('shows goal, streak, XP, week and next exam from the local history', async ({
  page,
}) => {
  await openWith(page, '/', {
    sessions: eightDayStreak(),
    exams: [exam('Later exam', '2026-06-01'), exam('Next exam up', '2026-03-12')],
  });

  const progress = page.getByRole('progressbar', {
    name: 'Progress towards the daily goal',
  });
  await expect(progress).toHaveAttribute('aria-valuenow', '25');
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
  await expect(page.getByText('4h 30m to go')).toBeVisible();

  // Today has not qualified yet, so the run ending yesterday still counts.
  await expect(stat(page, 'Current streak')).toContainText('8 days');
  await expect(stat(page, 'Total XP')).toContainText('130');
  await expect(stat(page, 'Past week')).toContainText('37h 30m');

  await expect(page.getByText('Next exam up')).toBeVisible();
  await expect(page.getByText('in 1 day', { exact: false })).toBeVisible();
  await expect(page.getByText('Later exam')).toHaveCount(0);

  await expect(
    page.getByRole('img', { name: /last 7 days\. Total 37h 30m, highest 6h/ }),
  ).toBeVisible();
  const table = await rows(page);
  expect(table).toHaveLength(7);
  expect(table[0]).toMatch(/Mar 5, 2026\s+6h\s+Yes/);
  expect(table[6]).toMatch(/Mar 11, 2026\s+1h 30m\s+No/);
});

test('a history without study in the last week is not an empty state', async ({
  page,
}) => {
  await openWith(page, '/', {
    sessions: [
      session('2026-01-10T16:00:00Z', 360),
      session('2026-01-11T16:00:00Z', 360),
    ],
  });
  await expect(stat(page, 'Current streak')).toContainText('0 days');
  await expect(stat(page, 'Current streak')).toContainText('Longest: 2 days');
  await expect(stat(page, 'Total XP')).toContainText('20');
  await expect(page.getByText('No study sessions yet')).toHaveCount(0);
  const table = await rows(page);
  expect(table).toHaveLength(7);
  for (const row of table) expect(row).toMatch(/\s0m\s+No$/);
});

test('moves on to the new day while the tab stays open', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();

  await page.clock.fastForward('09:05:00');
  await expect(page.getByText('0m of 6h', { exact: true })).toBeVisible();
  // March 11 did not qualify, so the streak ended with it (8.4).
  await expect(stat(page, 'Current streak')).toContainText('0 days');
  await expect(stat(page, 'Total XP')).toContainText('130');
});

test('picks up new sessions when the tab becomes visible again', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();

  await store(page, { sessions: [session('2026-03-11T11:00:00Z', 60)] });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('2h 30m of 6h')).toBeVisible();
});

test('offers a retry when the local data cannot be read', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
  await page.evaluate(() => {
    const original = IDBIndex.prototype.openCursor;
    const originalGetAll = IDBIndex.prototype.getAll;
    const fail = () => {
      throw new DOMException('Simulated failure', 'UnknownError');
    };
    IDBIndex.prototype.openCursor = fail;
    IDBIndex.prototype.getAll = fail;
    Object.assign(window, {
      repairStorage: () => {
        IDBIndex.prototype.openCursor = original;
        IDBIndex.prototype.getAll = originalGetAll;
      },
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const alert = page.getByRole('alert').filter({ hasText: 'could not be loaded' });
  await expect(alert).toBeVisible();

  await page.evaluate(() =>
    (window as unknown as { repairStorage: () => void }).repairStorage(),
  );
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`is accessible and fits a phone in the ${colorScheme} theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await openWith(page, '/', { sessions: eightDayStreak() });
    await expect(page.getByRole('img', { name: /last 7 days/ })).toBeVisible();
    await page.getByText('Show as table').click();
    await expect(page.locator('html')).toHaveClass(
      colorScheme === 'dark' ? /dark/ : /^(?!.*dark)/,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    const { violations } = await new AxeBuilder({ page }).include('main').analyze();
    expect(violations).toEqual([]);
  });
}
