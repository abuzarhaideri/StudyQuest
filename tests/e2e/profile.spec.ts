/** The user's own page: everything ever studied (2.2, 8.2-8.5). */
import { expect, test, type Page } from '@playwright/test';
import { NOW, TIMEZONE, openWith, session, store } from './helpers/studyData';

test.use({ timezoneId: TIMEZONE, locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

const total = (page: Page) => page.getByRole('region', { name: 'Total study time' });
const facts = (page: Page) => page.getByRole('main').locator('dl > div');

/** Two full days in January, eight in March, and a short one today. */
const HISTORY = [
  session('2026-01-10T16:00:00Z', 360),
  session('2026-01-11T16:00:00Z', 360),
  ...Array.from({ length: 8 }, (_, i) =>
    session(`2026-03-${String(3 + i).padStart(2, '0')}T16:00:00Z`, 360),
  ),
  session('2026-03-11T14:00:00Z', 90),
];

test('adds up everything since the first session', async ({ page }) => {
  await openWith(page, '/', { sessions: HISTORY });
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL('/profile');
  await expect(total(page)).toContainText('61h 30m');
  await expect(total(page)).toContainText('Since January 10, 2026.');
  await expect(facts(page)).toHaveText([
    'March49h 30m',
    'Days studied11',
    'Days with 6 hours or more10',
    'Current streak8 days',
    'Longest streak8 days',
    'XP150',
  ]);
});

test('follows new sessions and the calendar', async ({ page }) => {
  await openWith(page, '/profile', { sessions: HISTORY });
  await expect(total(page)).toContainText('61h 30m');
  // Overlaps the session of today by half an hour, which counts once.
  await store(page, { sessions: [session('2026-03-11T15:00:00Z', 60)] });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(total(page)).toContainText('62h');

  await page.clock.fastForward('09:05:00');
  await expect(facts(page).nth(3)).toHaveText('Current streak0 days');
  await expect(facts(page).nth(4)).toHaveText('Longest streak8 days');
  await expect(total(page)).toContainText('62h');
});

test('starts at zero and asks for nothing but the account', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/v1/')) calls.push(`${request.method()} ${pathname}`);
  });
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your profile');
  await expect(total(page)).toContainText('0m');
  await expect(total(page)).toContainText('It starts counting with your first session.');
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    '/login?next=%2Fprofile',
  );
  expect(new Set(calls)).toEqual(new Set(['GET /v1/auth/me']));
});
