import { expect, test } from '@playwright/test';

/**
 * E2e smoke (Requirement 16.4): the Next.js home page (dashboard) renders.
 */
test('home page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/studyquest/i);

  // Wait for loading skeleton to disappear.
  await page.waitForFunction(
    () => document.querySelectorAll('.animate-pulse').length === 0,
    { timeout: 10_000 },
  );

  // The dashboard renders either an empty state or the stats panel.
  const bodyText = await page.locator('body').innerText();
  const hasContent =
    /no study sessions/i.test(bodyText) ||
    /today.s study goal/i.test(bodyText) ||
    /last 7 days/i.test(bodyText) ||
    /current streak/i.test(bodyText);
  expect(hasContent).toBe(true);
});
