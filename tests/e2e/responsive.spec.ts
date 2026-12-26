import { expect, test } from '@playwright/test';

/** Layout from 360 px to desktop (Requirement 13.8). */

const ROUTES = [
  '/',
  '/sessions',
  '/subjects',
  '/focus',
  '/exams',
  '/analytics',
  '/profile',
  '/settings',
  '/offline',
  '/no-such-page',
];

for (const [width, height] of [
  [360, 740],
  [768, 1024],
  [1024, 768],
  [1280, 800],
]) {
  test(`no page scrolls sideways at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const route of ROUTES) {
      await page.goto(route);
      await expect(page.getByRole('heading').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, route).toBeLessThanOrEqual(0);
    }
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test('the bottom bar and the More sheet reach every page', async ({ page }) => {
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(bar.getByRole('link')).toHaveText([
      'Home',
      'Focus',
      'Sessions',
      'Ranks',
    ]);
    for (const link of await bar.getByRole('link').all()) {
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
    }

    const more = page.getByRole('button', { name: 'More' });
    await more.click();
    const sheet = page.getByRole('dialog', { name: 'More pages' });
    await expect(sheet.getByRole('link')).toHaveText([
      'Subjects',
      'Exams',
      'Analytics',
      'Groups',
      'Friends',
      'Profile',
      'Settings',
    ]);
    await sheet.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL('/settings');
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

    await more.click();
    await expect(sheet.locator('[aria-current="page"]')).toHaveText('Settings');
  });

  test('the More sheet works from the keyboard', async ({ page }) => {
    await page.goto('/');
    const more = page.getByRole('button', { name: 'More' });
    await more.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'More pages' });
    await expect(sheet.locator(':focus')).toHaveCount(1);
    for (let i = 0; i < 9; i++) {
      await page.keyboard.press('Tab');
      await expect(sheet.locator(':focus')).toHaveCount(1);
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();
  });

  test('the bottom bar does not cover the end of a page', async ({ page }) => {
    await page.goto('/settings');
    const last = page.getByRole('button', { name: 'Delete selected data' });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const button = await last.boundingBox();
    const bar = await page
      .getByRole('navigation', { name: 'Main navigation' })
      .boundingBox();
    if (!button || !bar) throw new Error('Expected both to be laid out');
    expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
  });
});
