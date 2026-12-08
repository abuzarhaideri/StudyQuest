import { expect, test } from '@playwright/test';

/**
 * E2e tests for the Subjects page (Requirements 4.1–4.4, 4.9, task 3.4).
 */
test.describe('Subjects page', () => {
  test('1. navigates to Subjects page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /subjects/i }).click();
    await expect(page).toHaveURL(/\/subjects/);
    await expect(
      page.getByRole('heading', { name: /subjects/i }),
    ).toBeVisible();
  });

  test('2–5. create subject, navigate to detail, create topic, delete subject', async ({
    page,
  }) => {
    await page.goto('/subjects');

    // ── 2. Create a subject ───────────────────────────────────────────────
    // Click the "Add subject" button (empty-state or list footer)
    await page.getByRole('button', { name: /add subject/i }).first().click();

    // Type a name in the inline input
    await page
      .getByRole('textbox', { name: /new subject name|subject name/i })
      .fill('Test Subject E2E');

    await page.getByRole('button', { name: /^add$/i }).click();

    // Subject should now be listed
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Test Subject E2E' }),
    ).toBeVisible();

    // ── 3. Navigate to subject detail and create a topic ─────────────────
    await page.getByRole('link', { name: /test subject e2e/i }).click();
    await expect(page).toHaveURL(/\/subjects\/.+/);
    await expect(
      page.getByRole('heading', { name: 'Test Subject E2E' }),
    ).toBeVisible();

    // Add a topic
    await page.getByRole('button', { name: /add topic/i }).click();
    await page
      .getByRole('textbox', { name: /new topic name|topic name/i })
      .fill('Topic One');
    await page.getByRole('button', { name: /^add$/i }).click();

    // Topic should appear in the list
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Topic One' }),
    ).toBeVisible();

    // ── 4. Navigate back and delete subject via confirmation dialog ───────
    await page.getByRole('link', { name: /all subjects/i }).click();
    await expect(page).toHaveURL(/\/subjects$/);

    await page
      .getByRole('button', { name: /delete subject test subject e2e/i })
      .click();

    // Confirm dialog should appear
    await expect(
      page.getByRole('dialog').getByText(/delete.*test subject e2e/i),
    ).toBeVisible();
    await page.getByRole('button', { name: /^delete$/i }).click();

    // ── 5. Verify subject is gone from list ───────────────────────────────
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Test Subject E2E' }),
    ).not.toBeVisible();
  });
});
