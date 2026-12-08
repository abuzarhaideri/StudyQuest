import { expect, test } from '@playwright/test';

/**
 * E2e tests for the Sessions page (Requirements 3.1, 3.5, task 3.3).
 * Dependency for e2e 11.1.
 */
test.describe('Sessions page', () => {
  test('1. navigates to Sessions page', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /sessions/i }).click();
    await expect(page).toHaveURL(/\/sessions/);
    await expect(
      page.getByRole('heading', { name: /study sessions/i }),
    ).toBeVisible();
  });

  test('2–6. create, verify, edit, delete a session', async ({ page }) => {
    await page.goto('/sessions');

    // ── 2. Create a session ───────────────────────────────────────────────
    await page.getByRole('button', { name: /add session/i }).click();
    // The form heading "New Session" confirms the form is open
    await expect(page.getByRole('heading', { name: /new session/i })).toBeVisible();

    // Use yesterday's date to ensure end time is never "in the future"
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    // Scope to the form to avoid ambiguity with the date filter input
    const form = page.locator('form[aria-label="Add session"]');
    await form.getByLabel('Date').fill(yesterday);
    await form.getByLabel('Start time').fill('08:00');
    await form.getByLabel('End time').fill('09:00');

    // Submit form — look for the submit button inside the form (has type=submit)
    await form.locator('button[type="submit"]').click();

    // ── 3. Verify it appears in the list ─────────────────────────────────
    await expect(page.getByRole('list', { name: /session list/i })).toBeVisible();
    // At least one list item with 60 min duration
    await expect(
      page.getByRole('listitem').filter({ hasText: /60 min|1h/i }).first(),
    ).toBeVisible();

    // ── 4. Edit the session ───────────────────────────────────────────────
    await page
      .getByRole('button', { name: /edit session/i })
      .first()
      .click();

    // Form heading changes to "Edit Session"
    await expect(page.getByRole('heading', { name: /edit session/i })).toBeVisible();

    // Scope to the edit form
    const editForm = page.locator('form[aria-label="Edit session"]');

    // Change end time to 10:00 (120 min session)
    await editForm.getByLabel('End time').fill('10:00');
    await editForm.getByRole('button', { name: /save changes/i }).click();

    // Should now show 2h or 120 min
    await expect(
      page.getByRole('listitem').filter({ hasText: /120 min|2h/i }).first(),
    ).toBeVisible();

    // ── 5. Delete the session ─────────────────────────────────────────────
    await page
      .getByRole('button', { name: /delete session/i })
      .first()
      .click();

    // Inline confirm appears
    await expect(
      page.getByRole('button', { name: /^delete$/i }).first(),
    ).toBeVisible();
    await page.getByRole('button', { name: /^delete$/i }).first().click();

    // ── 6. Verify list is empty ───────────────────────────────────────────
    await expect(
      page.getByText(/no sessions yet|no sessions match/i),
    ).toBeVisible();
  });
});
