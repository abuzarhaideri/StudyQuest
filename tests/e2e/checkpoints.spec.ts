import { expect, test } from '@playwright/test';

/**
 * E2e tests for checkpoint toggles on topics (Requirements 4.5, 4.6).
 *
 * Tests:
 *  1. Navigate to a subject detail page, create a topic and toggle each
 *     of the four checkpoints. After each toggle verify the button's
 *     aria-pressed reflects the new state and that re-reading the UI
 *     shows only the targeted checkpoint changed.
 */
test.describe('Checkpoint independence (e2e)', () => {
  test('create a topic and toggle each checkpoint independently', async ({ page }) => {
    await page.goto('/subjects');

    // ── Create a subject ─────────────────────────────────────────────────
    await page.getByRole('button', { name: /add subject/i }).first().click();
    await page
      .getByRole('textbox', { name: /new subject name|subject name/i })
      .fill('Checkpoint E2E Subject');
    await page.getByRole('button', { name: /^add$/i }).click();

    // Navigate to subject detail
    await page.getByRole('link', { name: /checkpoint e2e subject/i }).click();
    await expect(page).toHaveURL(/\/subjects\/.+/);

    // Add a topic
    await page.getByRole('button', { name: /add topic/i }).click();
    await page
      .getByRole('textbox', { name: /new topic name|topic name/i })
      .fill('Checkpoint Topic');
    await page.getByRole('button', { name: /^add$/i }).click();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'Checkpoint Topic' }),
    ).toBeVisible();

    // The topic row containing "Checkpoint Topic"
    const topicRow = page.getByRole('listitem').filter({ hasText: 'Checkpoint Topic' });

    const checkpointLabels = ['Early-bird', 'Intermediate', 'Revision done', 'Pro'] as const;

    // ── Toggle each checkpoint and verify independence ───────────────────
    for (const label of checkpointLabels) {
      // Get the specific button within the topic row
      const btn = topicRow.getByRole('button', { name: new RegExp(label, 'i') });

      // Initial state should be not pressed
      await expect(btn).toHaveAttribute('aria-pressed', 'false');

      // Click to toggle ON
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');

      // All other checkpoint buttons in the same row should still be false
      for (const otherLabel of checkpointLabels) {
        if (otherLabel === label) continue;
        const otherBtn = topicRow.getByRole('button', {
          name: new RegExp(otherLabel, 'i'),
        });
        await expect(otherBtn).toHaveAttribute('aria-pressed', 'false');
      }

      // Click to toggle OFF again (restore state for next iteration)
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'false');
    }
  });

  test('toggling one checkpoint does not affect others when multiple are set', async ({
    page,
  }) => {
    await page.goto('/subjects');

    // Create a subject
    await page.getByRole('button', { name: /add subject/i }).first().click();
    await page
      .getByRole('textbox', { name: /new subject name|subject name/i })
      .fill('MultiCheck E2E');
    await page.getByRole('button', { name: /^add$/i }).click();
    await page.getByRole('link', { name: /multicheck e2e/i }).click();

    // Add a topic
    await page.getByRole('button', { name: /add topic/i }).click();
    await page.getByRole('textbox', { name: /new topic name|topic name/i }).fill('Multi Topic');
    await page.getByRole('button', { name: /^add$/i }).click();

    const topicRow = page.getByRole('listitem').filter({ hasText: 'Multi Topic' });

    // Turn on Early-bird and Intermediate
    await topicRow.getByRole('button', { name: /early-bird/i }).click();
    await topicRow.getByRole('button', { name: /intermediate/i }).click();

    await expect(topicRow.getByRole('button', { name: /early-bird/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(topicRow.getByRole('button', { name: /intermediate/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Now toggle Revision done — the other two must stay as they are
    await topicRow.getByRole('button', { name: /revision done/i }).click();

    await expect(topicRow.getByRole('button', { name: /early-bird/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(topicRow.getByRole('button', { name: /intermediate/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(topicRow.getByRole('button', { name: /revision done/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(topicRow.getByRole('button', { name: /^pro/i })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});
