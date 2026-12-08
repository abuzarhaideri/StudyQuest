import { expect, test } from '@playwright/test';

/**
 * E2e tests for Exam Management (Requirements 6.1–6.5).
 *
 * Tests:
 *  1. Navigate to Exams via AppNav.
 *  2. Create an exam with a future date → verify it appears in Upcoming.
 *  3. Edit the exam (change title) → verify updated title.
 *  4. Delete the exam → verify it is gone.
 */

/** Returns a date string N days from today in YYYY-MM-DD format. */
function futureDateLocal(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

test.describe('Exam management', () => {
  test('1. Navigate to Exams page via AppNav', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /exams/i }).click();
    await expect(page).toHaveURL(/\/exams/);
    await expect(page.getByRole('heading', { name: /exams/i })).toBeVisible();
  });

  test('2–4. Create exam, verify in Upcoming, edit, delete, verify gone', async ({
    page,
  }) => {
    await page.goto('/exams');

    // ── 2. Create an exam with a future date ──────────────────────────────
    await page.getByRole('button', { name: /add exam/i }).click();

    // The form should appear
    await expect(page.getByRole('form', { name: /add exam|new exam/i })).toBeVisible();

    const futureDate = futureDateLocal(14); // 2 weeks from now

    await page.getByLabel('Exam name').fill('Final Maths E2E');
    await page.getByLabel('Exam date').fill(futureDate);

    // Submit
    await page.getByRole('button', { name: /add exam/i }).last().click();

    // ── 3. Verify it appears in Upcoming ──────────────────────────────────
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Final Maths E2E' }),
    ).toBeVisible();

    // Should show days-left badge
    await expect(page.getByText(/days left|day left/i)).toBeVisible();

    // ── 4. Edit the exam ───────────────────────────────────────────────────
    await page.getByRole('button', { name: /edit exam final maths e2e/i }).click();

    // Form should re-open in edit mode
    await expect(page.getByRole('form', { name: /edit exam/i })).toBeVisible();

    // Change the title
    const titleInput = page.getByLabel('Exam name');
    await titleInput.clear();
    await titleInput.fill('Final Maths E2E (Updated)');

    await page.getByRole('button', { name: /save changes/i }).click();

    // Updated title should now be visible
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Final Maths E2E (Updated)' }),
    ).toBeVisible();

    // ── 5. Delete the exam ─────────────────────────────────────────────────
    await page
      .getByRole('button', { name: /delete exam final maths e2e \(updated\)/i })
      .click();

    // ConfirmDialog appears
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: /^delete$/i }).click();

    // ── 6. Verify the exam is gone ────────────────────────────────────────
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Final Maths E2E (Updated)' }),
    ).not.toBeVisible();

    // Empty state for upcoming section
    await expect(page.getByText(/no upcoming exams/i)).toBeVisible();
  });

  test('reject past date for new exam', async ({ page }) => {
    await page.goto('/exams');

    await page.getByRole('button', { name: /add exam/i }).click();

    const pastDate = futureDateLocal(-5); // 5 days ago
    await page.getByLabel('Exam name').fill('Past Exam Test');
    await page.getByLabel('Exam date').fill(pastDate);
    await page.getByRole('button', { name: /add exam/i }).last().click();

    // Should show a validation error
    await expect(page.getByText(/must be in the future/i)).toBeVisible();
  });
});
