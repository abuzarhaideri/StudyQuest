import { expect, test, type Page } from '@playwright/test';

/** Theme preference (Requirements 11.1, 11.2, 11.6). */

const LIGHT = '#f8fafc';
const DARK = '#0b1120';

async function expectTheme(page: Page, theme: 'light' | 'dark') {
  const html = page.locator('html');
  if (theme === 'dark') await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
  await expect(html).toHaveCSS('color-scheme', theme);
  const themeColor = page.locator('meta[name="theme-color"]');
  await expect(themeColor).toHaveCount(1);
  await expect(themeColor).toHaveAttribute('content', theme === 'dark' ? DARK : LIGHT);
}

/** The saved preference; a reload right after a click could beat the write. */
function storedTheme(page: Page): Promise<unknown> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('StudyQuest');
        open.onsuccess = () => {
          const get = open.result
            .transaction('preferences')
            .objectStore('preferences')
            .get('prefs');
          get.onsuccess = () => {
            open.result.close();
            resolve(get.result?.theme);
          };
        };
      }),
  );
}

test.use({ colorScheme: 'light' });

test('a chosen theme applies at once and survives a reload', async ({ page }) => {
  await page.goto('/settings');
  await expectTheme(page, 'light');
  await expect(page.getByRole('radio', { name: 'System' })).toBeChecked();

  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expectTheme(page, 'dark');
  await expect.poll(() => storedTheme(page)).toBe('dark');

  await page.reload();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expectTheme(page, 'dark');

  await page.getByRole('link', { name: 'Exams' }).click();
  await expect(page).toHaveURL('/exams');
  await expectTheme(page, 'dark');
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
});

test('the saved theme is applied before the app code runs', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expect.poll(() => storedTheme(page)).toBe('dark');

  await page.route(/\/_next\/.*\.js/, (route) => route.abort());
  await page.reload();
  await expectTheme(page, 'dark');
  await expect(page.locator('html')).toBeVisible();
});

test('a first visit does not leave a half-created database behind', async ({ page }) => {
  await page.route(/\/_next\/.*\.js/, (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('html')).toBeVisible();
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});

test('"System" follows the device without a reload; a fixed theme does not', async ({
  page,
}) => {
  await page.goto('/settings');
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');

  await page.getByRole('radio', { name: 'Light' }).check({ force: true });
  await expectTheme(page, 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');

  await page.getByRole('radio', { name: 'System' }).check({ force: true });
  await expectTheme(page, 'dark');
});

test('other open tabs change with it', async ({ page, context }) => {
  await page.goto('/settings');
  const other = await context.newPage();
  await other.goto('/settings');
  await expectTheme(other, 'light');

  await page.getByRole('radio', { name: 'Dark' }).check({ force: true });
  await expectTheme(other, 'dark');
  await expect(other.getByRole('radio', { name: 'Dark' })).toBeChecked();
});
