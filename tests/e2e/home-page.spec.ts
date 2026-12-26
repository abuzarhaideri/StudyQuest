import { expect, test } from '@playwright/test';

test('shows Home with the app navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/studyquest/i);
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();

  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('link')).toHaveText([
    'Home',
    'Focus',
    'Sessions',
    'Subjects',
    'Exams',
    'Analytics',
    'Leaderboard',
    'Groups',
    'Friends',
    'Profile',
    'Settings',
  ]);
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Home');
});

test('marks the page the user navigated to', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Exams' }).click();
  await expect(page).toHaveURL('/exams');
  await expect(page.getByRole('navigation').locator('[aria-current="page"]')).toHaveText(
    'Exams',
  );
});

test('the page of a subject belongs to Subjects', async ({ page }) => {
  for (const path of ['/subjects', '/subjects/detail']) {
    await page.goto(path);
    await expect(
      page.getByRole('navigation').locator('[aria-current="page"]'),
    ).toHaveText('Subjects');
  }
});

test('the skip link is the first stop and moves focus to the content', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('main :focus')).toHaveCount(1);
});

test('an unknown address answers 404 with a way back', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(page).toHaveURL('/');
});

test('responses carry the security headers', async ({ request }) => {
  const headers = (await request.get('/')).headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['permissions-policy']).toContain('camera=()');
  expect((await request.get('/sw.js')).headers()['cache-control']).toBe('no-cache');
  // A browser must not remember for long that a file of another version is missing.
  const missing = await request.get('/_next/static/chunks/other-version.js');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).not.toContain('immutable');
});

test('a page that fails to load offers a reload instead of going blank', async ({
  page,
}) => {
  // Before the page opens, because links in view load their script ahead of time.
  await page.route(/\/chunks\/app\/exams\/page.*\.js/, (route) => route.abort());
  await page.goto('/');
  await page.getByRole('link', { name: 'Exams' }).click();
  await expect(page.getByText('This page could not be loaded')).toBeVisible();
  // The rest of the app stays usable.
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();

  await page.unroute(/\/chunks\/app\/exams\/page.*\.js/);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { name: 'Exams' })).toBeVisible();
});
