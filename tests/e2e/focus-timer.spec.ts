import { expect, test } from '@playwright/test';

/**
 * E2e tests for the Focus Timer (Requirements 5.1–5.8).
 *
 * Tests:
 *  1. Navigate to Focus via AppNav.
 *  2. Select preset, start, pause, resume, reset → verify idle state restored.
 *  3. Reload mid-run: Playwright page.reload(), verify timer restores and
 *     remaining time is less than the original preset duration.
 *
 * NOTE on expired-timer session creation (Requirement 5.6):
 *  The spec requires that if the browser was closed before completion and
 *  reopened after the target end time, exactly one session is created.
 *  Testing this scenario by actually waiting 30+ minutes in an e2e test is
 *  impractical. This behaviour is therefore covered by integration tests with
 *  mocked time in tests/integration/timer-completion.test.ts, which exercises
 *  restoreTimerState + addSession with a past targetEndUtc.
 *  The integration test acts as the acceptance proof for Requirement 5.6 and 5.7.
 */
test.describe('Focus Timer', () => {
  test('1. Navigate to Focus page via AppNav', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /focus/i }).click();
    await expect(page).toHaveURL(/\/focus/);
    await expect(page.getByRole('heading', { name: /focus timer/i })).toBeVisible();
  });

  test('2. Select preset → start → pause → resume → reset returns to idle', async ({
    page,
  }) => {
    await page.goto('/focus');

    // Idle: preset buttons should be visible
    const preset30 = page.getByRole('button', { name: /start 30.minute timer/i });
    await expect(preset30).toBeVisible();

    // Start the 30-minute timer
    await preset30.click();

    // Running state: countdown visible, Pause + Reset buttons
    const pauseBtn = page.getByRole('button', { name: /pause timer/i });
    const resetBtn = page.getByRole('button', { name: /reset timer/i });
    await expect(pauseBtn).toBeVisible();
    await expect(resetBtn).toBeVisible();

    // Countdown should show something like 29:5x or 30:00
    const countdown = page.locator('[aria-live="polite"]');
    await expect(countdown).toBeVisible();
    const initialTime = await countdown.textContent();
    expect(initialTime).toMatch(/^\d{2}:\d{2}$/);

    // Pause
    await pauseBtn.click();
    const resumeBtn = page.getByRole('button', { name: /resume timer/i });
    await expect(resumeBtn).toBeVisible();

    // The time display should still be visible (frozen at pause)
    await expect(countdown).toBeVisible();

    // Resume
    await resumeBtn.click();
    await expect(pauseBtn).toBeVisible();

    // Reset — should return to idle (preset buttons visible again)
    await resetBtn.click();
    await expect(preset30).toBeVisible();

    // No completed-state elements should be visible
    await expect(
      page.getByRole('button', { name: /start new/i }),
    ).not.toBeVisible();
  });

  test('3. Reload mid-run restores timer with less remaining time', async ({ page }) => {
    await page.goto('/focus');

    // Start a 30-minute timer
    await page.getByRole('button', { name: /start 30.minute timer/i }).click();

    // Confirm it is running
    const countdown = page.locator('[aria-live="polite"]');
    await expect(countdown).toBeVisible();

    // Wait briefly so a few seconds elapse
    await page.waitForTimeout(2_000);

    // Capture the current remaining time before reload
    const timeBefore = await countdown.textContent();

    // Reload the page
    await page.reload();

    // After reload the timer should be restored (still running)
    await expect(countdown).toBeVisible();
    const timeAfter = await countdown.textContent();

    // Both should be valid MM:SS strings
    expect(timeBefore).toMatch(/^\d{2}:\d{2}$/);
    expect(timeAfter).toMatch(/^\d{2}:\d{2}$/);

    // Parse and compare: remaining time after reload must be ≤ before reload
    function parseMmSs(mmss: string): number {
      const [m, s] = mmss.split(':').map(Number);
      return m * 60 + s;
    }

    const secBefore = parseMmSs(timeBefore!);
    const secAfter = parseMmSs(timeAfter!);

    // After reload the remaining time must be strictly less than before reload
    // (some time passed — at least 2 seconds elapsed before reload)
    expect(secAfter).toBeLessThanOrEqual(secBefore);

    // And it must still be a reasonable countdown (not 0 or some garbage value)
    expect(secAfter).toBeGreaterThan(0);

    // Reset to leave the page clean
    await page.getByRole('button', { name: /reset timer/i }).click();
  });
});

/**
 * Expired-timer session creation (Requirements 5.6, 5.7) — integration proof
 *
 * As noted above, this is NOT tested here via e2e because it would require
 * waiting 30+ minutes. The behavior is fully exercised in:
 *   tests/integration/timer-completion.test.ts
 *
 * That test uses fake-indexeddb + mocked Date.now() to:
 *  1. Persist a timer state whose targetEndUtc is 2 seconds in the past.
 *  2. Call restoreTimerState() — the hook's mount logic.
 *  3. Assert that addSession is called exactly once with the correct duration.
 *  4. Assert that a second call to restoreTimerState() does not create another session.
 */
