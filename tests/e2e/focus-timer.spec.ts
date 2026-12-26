import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { putRecord, readStore, seedSubject, sessionRecord } from './helpers/studyDb';

/**
 * Focus timer (Requirements 3.6, 3.9, 5.1-5.8, 11.3), with the browser clock
 * under test control so that whole 30-minute runs are really played through.
 */

test.use({ timezoneId: 'UTC', locale: 'en-US' });

const START = new Date('2024-06-12T10:00:00.000Z');

interface Stored {
  id: string;
  source: string;
  durationMin: number;
  startedAtUtc: string;
  subjectId: string | null;
  topicId: string | null;
}

const countdown = (page: Page) => page.getByRole('timer');
const startButton = (page: Page, minutes = 30) =>
  page.getByRole('button', { name: `Start ${minutes}-minute timer` });
const savedMessage = (page: Page) => page.getByText('study session has been saved');
const timerSessions = async (page: Page) =>
  (await readStore<Stored>(page, 'sessions')).filter((s) => s.source === 'timer');

/** Opens the timer on a fake clock that ticks normally and can be moved ahead. */
async function openTimer(context: BrowserContext, page: Page) {
  await context.clock.install({ time: START });
  await page.goto('/focus');
  await expect(startButton(page)).toBeVisible();
}

/** The countdown shows `minutes`, less the little real time the test itself takes. */
async function expectRemaining(page: Page, minutes: number) {
  await expect
    .poll(async () => {
      const [min, sec] = (await countdown(page).innerText()).split(':').map(Number);
      const seconds = min! * 60 + sec!;
      return seconds <= minutes * 60 && seconds > minutes * 60 - 45;
    })
    .toBe(true);
}

test('the navigation opens the timer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Focus', exact: true }).first().click();
  await expect(page).toHaveURL(/\/focus$/);
  await expect(
    page.getByRole('heading', { level: 1, name: '6h left today to start a streak' }),
  ).toBeVisible();
});

test('the default duration from preferences is preselected and can be changed', async ({
  page,
}) => {
  await page.goto('/focus');
  await expect(page.getByRole('radio', { name: '30 minutes' })).toBeChecked();
  await putRecord(page, 'preferences', {
    id: 'prefs',
    theme: 'system',
    defaultTimerMin: 60,
    timezoneOverride: null,
  });
  await page.reload();
  await expect(page.getByRole('radio', { name: '60 minutes, default' })).toBeChecked();
  await expect(startButton(page, 60)).toBeVisible();

  await page.getByRole('radio', { name: '60 minutes, default' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '90 minutes' })).toBeChecked();
  await startButton(page, 90).click();
  await expectRemaining(page, 90);
});

test('pause freezes the countdown, resume continues it, cancel saves nothing', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await startButton(page).click();
  await expectRemaining(page, 30);
  await context.clock.runFor('10:00');
  await expectRemaining(page, 20);
  await expect(page).toHaveTitle(/^(20:00|19:\d\d) — /);

  await page.getByRole('button', { name: 'Pause timer' }).click();
  await expect(page.getByRole('button', { name: 'Resume timer' })).toBeFocused();
  const frozen = await countdown(page).innerText();
  await context.clock.runFor('45:00');
  await expect(countdown(page)).toHaveText(frozen);
  await expect(page).toHaveTitle(`${frozen} (paused) — StudyQuest`);

  await page.getByRole('button', { name: 'Resume timer' }).click();
  await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
  await context.clock.runFor('05:00');
  await expectRemaining(page, 15);

  await page.getByRole('button', { name: 'Cancel timer' }).click();
  await expect(startButton(page)).toBeVisible();
  await expect(page).toHaveTitle('Focus Timer — StudyQuest');
  await context.clock.fastForward('01:00:00');
  expect(await readStore(page, 'sessions')).toEqual([]);
});

test('a full 30-minute run saves exactly one session with its subject and topic', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  const { subjectId, topicIds } = await seedSubject(page, 'Maths', [
    'Algebra',
    'Geometry',
  ]);
  await page.reload();
  await page.getByLabel('What to study').selectOption('Geometry');
  await startButton(page).click();
  await expect(page.getByText('Geometry', { exact: true })).toBeVisible();
  await expect(page.getByText('Maths', { exact: true })).toBeVisible();

  await context.clock.runFor('29:00');
  await expectRemaining(page, 1);
  expect(await timerSessions(page)).toEqual([]);

  await context.clock.runFor('01:00');
  await expect(savedMessage(page)).toBeVisible();
  await context.clock.runFor('10:00');
  const sessions = await timerSessions(page);
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({
    durationMin: 30,
    subjectId,
    topicId: topicIds[1],
  });

  // Reloading the finished timer shows it again without saving it again.
  await page.reload();
  await expect(savedMessage(page)).toBeVisible();
  await page.getByRole('button', { name: 'Start another' }).click();
  await expect(startButton(page)).toBeVisible();
  await page.goto('/sessions');
  await expect(
    page.getByRole('group', { name: 'Session list' }).getByRole('listitem'),
  ).toHaveCount(1);
  await expect(page.getByText('Maths · Geometry')).toBeVisible();
});

test('Start is above the navigation bar on a small phone', async ({ context, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openTimer(context, page);
  const start = (await startButton(page).boundingBox())!;
  const bar = (await page
    .getByRole('navigation', { name: 'Main navigation' })
    .boundingBox())!;
  expect(start.y + start.height).toBeLessThan(bar.y);
});

test('a topic brings itself to the timer, and only the countdown stays on screen', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  const { subjectId, topicIds } = await seedSubject(page, 'Maths', ['Algebra']);
  await page.goto(`/subjects/detail#${subjectId}/${topicIds[0]}`);
  await page.getByRole('link', { name: 'Study this topic' }).click();
  await expect(page.getByLabel('What to study')).toHaveValue(
    `${subjectId}/${topicIds[0]}`,
  );
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav).toBeVisible();

  await startButton(page).click();
  await expect(page.getByText('Maths', { exact: true })).toBeVisible();
  await expect(nav).toHaveCount(0);
  await page.getByRole('link', { name: /^Back to Home/ }).click();
  await expect(nav).toBeVisible();
  await page.getByRole('link', { name: 'Timer running' }).click();
  await expectRemaining(page, 30);

  await context.clock.runFor('30:01');
  await expect(savedMessage(page)).toBeVisible();
  await expect(nav).toBeVisible();
  expect(await timerSessions(page)).toMatchObject([{ subjectId, topicId: topicIds[0] }]);

  // The headline counts what was just studied.
  await page.getByRole('button', { name: 'Start another' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    '5h 30m left today to start a streak',
  );
});

test('a reload mid-run keeps the countdown and still yields one session', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await startButton(page).click();
  await context.clock.runFor('12:00');
  await expectRemaining(page, 18);
  await page.reload();
  await expectRemaining(page, 18);
  await context.clock.runFor('18:00');
  await expect(savedMessage(page)).toBeVisible();
  expect(await timerSessions(page)).toHaveLength(1);
});

test('a timer that ended while the browser was closed is saved once on return', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await startButton(page).click();
  await expect(countdown(page)).toBeVisible();
  const startedAt = (await readStore<Stored>(page, 'timerState'))[0]!.startedAtUtc;
  await page.close();
  await context.clock.fastForward('05:00:00');

  const later = await context.newPage();
  await later.goto('/focus');
  await expect(savedMessage(later)).toBeVisible();
  const sessions = await timerSessions(later);
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({ durationMin: 30, startedAtUtc: startedAt });
});

test('two open tabs share one run and save it once', async ({ context, page }) => {
  await openTimer(context, page);
  const second = await context.newPage();
  await second.goto('/focus');
  await expect(startButton(second)).toBeVisible();

  await startButton(page).click();
  await expectRemaining(second, 30);
  await second.getByRole('button', { name: 'Pause timer' }).click();
  await page.getByRole('button', { name: 'Resume timer' }).click();
  await expect(second.getByRole('button', { name: 'Pause timer' })).toBeVisible();

  await context.clock.runFor('30:01');
  await expect(savedMessage(page)).toBeVisible();
  await expect(savedMessage(second)).toBeVisible();
  expect(await timerSessions(page)).toHaveLength(1);
});

test.describe('overlap with a manual session', () => {
  async function finishOverlapping(context: BrowserContext, page: Page) {
    await openTimer(context, page);
    await putRecord(
      page,
      'sessions',
      sessionRecord({
        startedAtUtc: '2024-06-12T10:10:00.000Z',
        durationMin: 10,
        subjectNameSnapshot: 'History',
      }),
    );
    await startButton(page).click();
    await expect(countdown(page)).toBeVisible();
    await context.clock.runFor('30:01');
    await expect(page.getByRole('heading', { name: 'Keep this session?' })).toBeVisible();
    await expect(page.getByText(/Jun 12, 2024.*10:10.*10:20.*History/)).toBeVisible();
    await expect(savedMessage(page)).toHaveCount(0);
    expect(await timerSessions(page)).toEqual([]);

    // The open question survives a reload.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Keep this session?' })).toBeVisible();
    expect(await timerSessions(page)).toEqual([]);
  }

  test('keep saves it', async ({ context, page }) => {
    await finishOverlapping(context, page);
    await page.getByRole('button', { name: 'Keep session' }).click();
    await expect(savedMessage(page)).toBeVisible();
    expect(await timerSessions(page)).toHaveLength(1);
  });

  test('discard saves nothing and frees the timer', async ({ context, page }) => {
    await finishOverlapping(context, page);
    await page.getByRole('button', { name: 'Discard session' }).click();
    await expect(startButton(page)).toBeVisible();
    expect(await timerSessions(page)).toEqual([]);
    await page.reload();
    await expect(startButton(page)).toBeVisible();
  });
});

test('a long subject name does not hide what the finished timer overlaps', async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openTimer(context, page);
  const word =
    'Rindfleischetikettierungsueberwachungsaufgabenuebertragungsgesetz_Kurs_2024_Teil_1';
  await putRecord(
    page,
    'sessions',
    sessionRecord({
      startedAtUtc: '2024-06-12T10:10:00.000Z',
      durationMin: 10,
      subjectNameSnapshot: word,
    }),
  );
  await startButton(page).click();
  await expect(countdown(page)).toBeVisible();
  await context.clock.runFor('30:01');
  await expect(page.getByRole('heading', { name: 'Keep this session?' })).toBeVisible();

  for (const text of [/is not saved yet/, word, /If you keep it/]) {
    const box = await page.getByRole('main').getByText(text).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('a failed save says so, keeps the run, and can be retried', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await startButton(page).click();
  await expect(countdown(page)).toBeVisible();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add;
    Object.assign(window, {
      repairStorage: () => {
        IDBObjectStore.prototype.add = original;
      },
    });
    IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args) {
      if (this.name === 'sessions') {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      return original.apply(this, args);
    };
  });
  await context.clock.runFor('30:01');
  await expect(page.getByRole('heading', { name: 'Session not saved' })).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'out of storage' }),
  ).toBeVisible();
  await expect(savedMessage(page)).toHaveCount(0);
  expect(await timerSessions(page)).toEqual([]);

  await page.evaluate(() =>
    (window as unknown as { repairStorage: () => void }).repairStorage(),
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(savedMessage(page)).toBeVisible();
  expect(await timerSessions(page)).toHaveLength(1);
});

test('screen readers hear state changes, not every second', async ({ context, page }) => {
  await openTimer(context, page);
  await page.evaluate(() => {
    const spoken: string[] = [];
    Object.assign(window, { spoken });
    new MutationObserver((records) => {
      for (const { target } of records) {
        const element = target instanceof Element ? target : target.parentElement;
        const region = element?.closest('[role="status"], [aria-live="polite"]');
        if (region) spoken.push(region.textContent ?? '');
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  await startButton(page).click();
  const first = await countdown(page).innerText();
  await context.clock.runFor('00:20');
  await expect(countdown(page)).not.toHaveText(first);
  await page.getByRole('button', { name: 'Pause timer' }).click();
  await expect(page.getByRole('button', { name: 'Resume timer' })).toBeVisible();
  const spoken = await page.evaluate(
    () => (window as unknown as { spoken: string[] }).spoken,
  );
  expect(new Set(spoken)).toEqual(
    new Set(['Timer running, 30 minutes.', 'Timer paused.']),
  );
  expect(spoken.length).toBeLessThanOrEqual(4);
});

test('a timer that ends while another page is open is saved and reported there', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await startButton(page).click();
  await expect(countdown(page)).toBeVisible();
  await page.getByRole('link', { name: /^Back to Home/ }).click();
  await page.getByRole('link', { name: 'Sessions', exact: true }).first().click();
  await expect(page.getByText('No sessions yet')).toBeVisible();
  await context.clock.runFor('30:01');
  await expect(page.getByText('Your 30-minute session has been saved.')).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Session list' }).getByRole('listitem'),
  ).toHaveCount(1);
  expect(await timerSessions(page)).toHaveLength(1);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByText('has been saved')).toHaveCount(0);
  expect(await readStore(page, 'timerState')).toEqual([]);
});

test('leaving the timer gives the next page its own title', async ({ context, page }) => {
  await openTimer(context, page);
  await startButton(page).click();
  await expect(page).toHaveTitle(/^(30:00|29:\d\d) — /);
  await page.getByRole('link', { name: /^Back to Home/ }).click();
  await page.getByRole('link', { name: 'Sessions', exact: true }).first().click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Study Sessions' }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/Sessions/);
});

test('Home leads back to an open timer instead of offering another', async ({
  context,
  page,
}) => {
  await openTimer(context, page);
  await seedSubject(page, 'Maths', ['Algebra']);
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  await startButton(page).click();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  const back = page.getByRole('link', { name: /^Back to Home/ });
  await back.click();
  await expect(page.getByText('Your focus timer is running.')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Start block/ })).toHaveCount(0);
  await expect(
    nav.getByRole('link', { name: /^Focus\s*\(timer running\)$/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Open timer' }).click();
  await page.getByRole('button', { name: 'Pause timer' }).click();
  await back.click();
  await expect(page.getByText('Your focus timer is paused.')).toBeVisible();
  await page.getByRole('link', { name: 'Open timer' }).click();
  await page.getByRole('button', { name: 'Cancel timer' }).click();
  await nav.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('link', { name: 'Start block 1' })).toHaveAttribute(
    'href',
    /^\/focus#.+/,
  );
});
