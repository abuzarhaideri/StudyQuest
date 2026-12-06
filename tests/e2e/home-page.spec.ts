import { expect, test } from '@playwright/test';

/**
 * E2e smoke (Requirement 16.4): the Next.js home page renders.
 * Full user-workflow e2e tests arrive with the Phase 3+ features.
 */
test('home page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/studyquest/i);
  await expect(
    page.getByRole('heading', { level: 1, name: /studyquest/i }),
  ).toBeVisible();
});
