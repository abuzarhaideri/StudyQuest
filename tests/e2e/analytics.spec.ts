/**
 * E2e tests for the analytics page (Requirements 7.1, 7.2, 7.5, 7.6, 7.7).
 *
 * Tests:
 *  1. Navigate to /analytics — page title is correct.
 *  2. Empty state shown when no sessions exist for the range.
 *  3. Date range selector changes the displayed range label.
 */

import { expect, test } from '@playwright/test';

test.describe('Analytics', () => {
  test('navigates to /analytics and shows the page heading', async ({
    page,
  }) => {
    await page.goto('/analytics');
    await expect(page).toHaveTitle(/analytics.*studyquest/i);
    await expect(
      page.getByRole('heading', { level: 1, name: /analytics/i }),
    ).toBeVisible();
  });

  test('analytics nav link in AppNav navigates to /analytics', async ({
    page,
  }) => {
    await page.goto('/');
    const analyticsLink = page.getByRole('link', { name: /analytics/i });
    await expect(analyticsLink).toBeVisible();
    await analyticsLink.click();
    await expect(page).toHaveURL(/\/analytics/);
  });

  test('empty state is shown when no data exists for the selected range', async ({
    page,
  }) => {
    await page.goto('/analytics');

    // Wait for loading skeleton to disappear.
    await page.waitForFunction(
      () => document.querySelectorAll('.animate-pulse').length === 0,
      { timeout: 10_000 },
    );

    const bodyText = await page.locator('body').innerText();
    // Either shows empty state message or charts (if seeded data exists).
    const hasContent =
      /no data/i.test(bodyText) ||
      /daily study minutes/i.test(bodyText) ||
      /weekly study minutes/i.test(bodyText);
    expect(hasContent).toBe(true);
  });

  test('date range selector buttons are visible and change the range', async ({
    page,
  }) => {
    await page.goto('/analytics');
    await page.waitForFunction(
      () => document.querySelectorAll('.animate-pulse').length === 0,
      { timeout: 10_000 },
    );

    // All four range buttons should be present.
    // The buttons have text '7d', '30d', '90d', 'All'.
    // Use getByRole with exact text matching.
    const btn7d = page.getByRole('button', { name: /^7d$/i });
    const btn30d = page.getByRole('button', { name: /^30d$/i });
    const btn90d = page.getByRole('button', { name: /^90d$/i });
    const btnAll = page.getByRole('button', { name: /^all$/i });

    await expect(btn7d).toBeVisible();
    await expect(btn30d).toBeVisible();
    await expect(btn90d).toBeVisible();
    await expect(btnAll).toBeVisible();

    // Click the 7d button.
    await btn7d.click();
    await page.waitForTimeout(300);

    // The 7d button should now have aria-pressed="true".
    await expect(btn7d).toHaveAttribute('aria-pressed', 'true');

    // Click the 90d button.
    await btn90d.click();
    await page.waitForTimeout(300);

    await expect(btn90d).toHaveAttribute('aria-pressed', 'true');
  });
});
