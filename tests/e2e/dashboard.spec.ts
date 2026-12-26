/** Home with known local data (Requirements 2.1-2.6, 8.2-8.5, 13.x). */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  NOW,
  TIMEZONE,
  exam,
  openWith,
  preferences,
  session,
  store,
  subject,
  topic,
} from './helpers/studyData';

test.use({ timezoneId: TIMEZONE, locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

const expectStreak = (page: Page, days: string) =>
  expect(page.getByRole('banner').getByText(days)).toBeVisible();
const month = (page: Page) => page.getByRole('img', { name: /^March: / });

/** March 3-10 qualified (8 days), today has 1h 30m so far. */
function eightDayStreak() {
  const days = Array.from({ length: 8 }, (_, i) =>
    session(`2026-03-${String(3 + i).padStart(2, '0')}T16:00:00Z`, 360),
  );
  return [...days, session('2026-03-11T14:00:00Z', 90)];
}

/** Read out in full, shown short: the last seven of those days. */
const LAST_WEEK = [
  /^Thursday: 6h/,
  /^Friday: 6h/,
  /^Saturday: 6h/,
  /^Sunday: 6h/,
  /^Monday: 7h/,
  /^Tuesday: 7h 35m7\.5hT$/,
  /^Today: 1h 30m1\.5hW$/,
];

test('explains how to start when nothing was recorded yet', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/studyquest/i);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Welcome to StudyQuest',
  );
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Start the focus timer' })).toHaveAttribute(
    'href',
    '/focus',
  );
  await expect(
    page.getByRole('link', { name: 'Add your first session' }),
  ).toHaveAttribute('href', '/sessions');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

test('shows an upcoming exam even without sessions', async ({ page }) => {
  await openWith(page, '/', { exams: [exam('Biology final', '2026-03-13')] });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '2 days to Biology final',
  );
  await expect(page.getByText('The exam is on Fri, Mar 13, 2026.')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();
});

test('shows goal, streak, month and next exam from the local history', async ({
  page,
}) => {
  await openWith(page, '/', {
    sessions: eightDayStreak(),
    exams: [exam('Later exam', '2026-06-01'), exam('Next exam up', '2026-03-12')],
  });

  const progress = page.getByRole('progressbar', {
    name: 'Progress towards the daily goal',
  });
  await expect(progress).toHaveAttribute('aria-valuenow', '25');
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
  await expect(page.getByText('4h 30m more keeps your streak.').last()).toBeVisible();
  // 8 days of 6 hours, and what today adds so far, are worth the same as on the profile.
  const xp = page.getByText(/[\d,]+ XP so far\./).last();
  await expect(xp).toBeVisible();
  const total = /([\d,]+) XP/.exec((await xp.textContent()) ?? '')?.[1];
  await expect(
    page.getByRole('list', { name: 'Last 7 days' }).getByRole('listitem'),
  ).toHaveText([...Array<RegExp>(6).fill(/: 6h6h.$/), /^Today: 1h 30m1\.5hW$/]);

  // Today has not qualified yet, so the run ending yesterday still counts.
  await expectStreak(page, '8 days');
  await expect(month(page)).toHaveAccessibleName(
    'March: goal reached on 8 days, some study on 1 day, 49h 30m in total.',
  );

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '1 day to Next exam up',
  );
  await expect(page.getByText('Later exam')).toHaveCount(0);

  await page.goto('/profile');
  await expect(page.getByText('XP', { exact: true }).locator('..')).toHaveText(
    `XP${total}`,
  );
});

test('a history without study in the last week is not an empty state', async ({
  page,
}) => {
  await openWith(page, '/', {
    sessions: [
      session('2026-01-10T16:00:00Z', 360),
      session('2026-01-11T16:00:00Z', 360),
    ],
  });
  await expectStreak(page, '0 days');
  await expect(month(page)).toHaveAccessibleName(/0m in total/);
  await expect(page.getByText(/^No subjects yet/)).toBeVisible();
  await expect(page.getByText('No study sessions yet')).toHaveCount(0);
});

test('moves on to the new day while the tab stays open', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();

  await page.clock.fastForward('09:05:00');
  await expect(page.getByText('0m of 6h', { exact: true })).toBeVisible();
  // March 11 did not qualify, so the streak ended with it (8.4).
  await expectStreak(page, '0 days');
});

test('picks up new sessions when the tab becomes visible again', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();

  await store(page, { sessions: [session('2026-03-11T11:00:00Z', 60)] });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('2h 30m of 6h')).toBeVisible();
});

test('offers a retry when the local data cannot be read', async ({ page }) => {
  await openWith(page, '/', { sessions: eightDayStreak() });
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
  await page.evaluate(() => {
    const original = IDBIndex.prototype.openCursor;
    const originalGetAll = IDBIndex.prototype.getAll;
    const fail = () => {
      throw new DOMException('Simulated failure', 'UnknownError');
    };
    IDBIndex.prototype.openCursor = fail;
    IDBIndex.prototype.getAll = fail;
    Object.assign(window, {
      repairStorage: () => {
        IDBIndex.prototype.openCursor = original;
        IDBIndex.prototype.getAll = originalGetAll;
      },
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const alert = page.getByRole('alert').filter({ hasText: 'could not be loaded' });
  await expect(alert).toBeVisible();

  await page.evaluate(() =>
    (window as unknown as { repairStorage: () => void }).repairStorage(),
  );
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('1h 30m of 6h')).toBeVisible();
});

const TOPICS = {
  subjects: [subject('bio', 'Biology'), subject('chem', 'Chemistry')],
  topics: [
    topic('cells', 'bio', 'Cells', ['earlyBird', 'intermediate', 'revisionDone', 'pro']),
    topic('acids', 'chem', 'Acids', ['earlyBird']),
    topic('genes', 'bio', 'Genes'),
  ],
  sessions: [
    session('2026-03-10T14:00:00Z', 95, { subjectId: 'chem', topicId: 'acids' }),
    session('2026-03-09T14:00:00Z', 60, { subjectId: 'bio', topicId: 'cells' }),
    session('2026-03-09T16:00:00Z', 60, { subjectId: 'bio', topicId: 'cells' }),
  ],
};

const checklist = (page: Page) => page.getByRole('region', { name: 'Topics' });
const filter = (page: Page, name: RegExp) =>
  page.getByRole('group', { name: 'Show topics' }).getByRole('button', { name });

test('lists the topics by subject in the order they were added', async ({ page }) => {
  await openWith(page, '/', TOPICS);
  await expect(page.getByText('1 of 3 finished, 5 of 12 checkpoints')).toBeVisible();
  const rows = checklist(page).locator('tbody tr');
  await expect(rows).toHaveText(['CellsMar 9', 'GenesNever', 'AcidsYesterday']);
  await expect(page.getByRole('button', { name: /^Biology/ })).toContainText('1 / 2');
  await rows.nth(0).getByRole('link', { name: 'Cells' }).click();
  await expect(page).toHaveURL('/subjects/detail#bio/cells');
  await expect(page.getByRole('region', { name: 'Cells' })).toBeVisible();
});

test('topics are ticked and filtered here, and stay until the filter changes', async ({
  page,
}) => {
  await openWith(page, '/', TOPICS);
  const rows = checklist(page).locator('tbody tr');
  await filter(page, /^To revise 1$/).click();
  await expect(rows).toHaveText(['AcidsYesterday']);

  const box = page.getByRole('checkbox', { name: 'Acids: Revision done' });
  await box.press('Space');
  await expect(filter(page, /^To revise 0$/)).toBeVisible();
  await expect(box).toBeChecked();
  await expect(box).toBeFocused();
  await expect(page.getByText('1 of 3 finished, 6 of 12 checkpoints')).toBeVisible();

  await filter(page, /^Not started 1$/).click();
  await expect(rows).toHaveText(['GenesNever']);
  await filter(page, /^To revise 0$/).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByText(/^Nothing to revise/)).toBeVisible();
  await filter(page, /^All 3$/).click();
  await expect(rows).toHaveCount(3);
});

test('a long list opens at the subject to continue with', async ({ page }) => {
  await openWith(page, '/', {
    subjects: TOPICS.subjects,
    topics: Array.from({ length: 9 }, (_, i) =>
      topic(`t${i}`, i < 5 ? 'bio' : 'chem', `Topic ${i}`, i < 4 ? ['pro'] : []),
    ),
    sessions: [
      session('2026-03-10T14:00:00Z', 60, { subjectId: 'chem', topicId: 't5' }),
      ...[6, 7, 8].map((i) =>
        session(`2026-03-0${i}T14:00:00Z`, 60, { subjectId: 'chem', topicId: `t${i}` }),
      ),
    ],
  });
  const biology = page.getByRole('button', { name: /^Biology/ });
  const chemistry = page.getByRole('button', { name: /^Chemistry/ });
  await expect(biology).toHaveAttribute('aria-expanded', 'true');
  await expect(chemistry).toHaveAttribute('aria-expanded', 'false');
  await expect(checklist(page).locator('tbody tr')).toHaveCount(5);
  await chemistry.press('Enter');
  await expect(checklist(page).locator('tbody tr')).toHaveCount(9);
  await biology.press('Enter');
  await expect(checklist(page).locator('tbody tr')).toHaveCount(4);
});

test('a checkpoint that cannot be saved is reported and comes back', async ({ page }) => {
  await openWith(page, '/', TOPICS);
  const box = page.getByRole('checkbox', { name: 'Genes: Pro' });
  await expect(box).not.toBeChecked();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Simulated failure', 'QuotaExceededError');
    };
  });
  await box.press('Space');
  const alert = checklist(page).getByRole('alert');
  await expect(alert).toBeInViewport();
  await expect(box).not.toBeChecked();
  await page.getByRole('button', { name: 'Dismiss message' }).press('Enter');
  await expect(alert).toHaveCount(0);
  await expect(box).toBeFocused();
});

test('two ticks in a row hit the same topic, also below a message', async ({ page }) => {
  await openWith(page, '/', TOPICS);
  await page.getByRole('button', { name: 'Add topic' }).click();
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Plants');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Added topic "Plants".')).toBeVisible();
  const box = (label: string) => page.getByRole('checkbox', { name: `Genes: ${label}` });
  await box('Pro').scrollIntoViewIfNeeded();
  const first = (await box('Early-bird').boundingBox())!;
  const second = (await box('Intermediate').boundingBox())!;
  await page.mouse.click(first.x + 9, first.y + 9);
  await expect(box('Early-bird')).toBeChecked();
  await expect(page.getByText('6 of 16 checkpoints')).toBeVisible();
  await page.mouse.click(second.x + 9, second.y + 9);
  await expect(box('Intermediate')).toBeChecked();
});

test('a filter chosen earlier does not hide a subject without topics', async ({
  page,
}) => {
  await openWith(page, '/', TOPICS);
  await filter(page, /^Finished 1$/).click();
  await page.getByRole('link', { name: 'Subjects', exact: true }).click();
  for (const name of ['Biology', 'Chemistry']) {
    await page.getByRole('button', { name: `Delete subject ${name}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill('History');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Added subject "History".')).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open History' })).toBeVisible();
});

test('a phone ticks topics in the list and comes back to the same filter', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWith(page, '/', TOPICS);
  await filter(page, /^To revise 1$/).click();
  const box = page.getByRole('checkbox', { name: 'Acids: Intermediate' });
  await box.click();
  await expect(page.getByText('6 of 12 checkpoints')).toBeVisible();
  await expect(box).toBeChecked();

  await page.getByRole('list', { name: 'Topics in Chemistry' }).getByRole('link').click();
  await expect(page.getByRole('region', { name: 'Acids' })).toBeVisible();
  await page.goBack();
  await expect(filter(page, /^To revise 1$/)).toHaveAttribute('aria-pressed', 'true');
  await expect(box).toBeChecked();
});

test('adds subjects and topics without leaving the page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await page.getByRole('textbox', { name: 'New subject name' }).fill('Biology');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Added subject "Biology".')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Biology' })).toBeVisible();

  const addTopic = page.getByRole('button', { name: 'Add topic' });
  await addTopic.press('Enter');
  await page.getByRole('textbox', { name: 'New topic name' }).fill('Cells');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Added topic "Cells".')).toBeVisible();
  await expect(addTopic).toBeFocused();
  await expect(checklist(page).locator('tbody tr')).toHaveText(['CellsNever']);
});

for (const theme of ['light', 'dark'] as const) {
  test(`is accessible and fits a phone in the ${theme} theme`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWith(page, '/', {
      ...TOPICS,
      sessions: [...TOPICS.sessions, ...eightDayStreak()],
      preferences: preferences(theme),
    });
    await expect(
      page.getByRole('list', { name: 'Last 7 days' }).getByRole('listitem'),
    ).toHaveText(LAST_WEEK);
    await expect(page.getByRole('list', { name: 'Topics in Biology' })).toContainText(
      'Cells',
    );
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    const { violations } = await new AxeBuilder({ page }).include('main').analyze();
    expect(violations).toEqual([]);
  });
}
