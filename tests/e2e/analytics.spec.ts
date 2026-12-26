/** Analytics and CSV export with known local data (Requirements 3.7, 7.1-7.7). */
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readRecords } from '../unit/helpers/csv';
import {
  NOW,
  TIMEZONE,
  exam,
  openWith,
  preferences,
  session,
  subject,
  topic,
  type StudyRecords,
} from './helpers/studyData';

test.use({ timezoneId: TIMEZONE, locale: 'en-US' });

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
});

const DATA: StudyRecords = {
  subjects: [subject('maths', 'Maths'), subject('physics', 'Physics')],
  topics: [
    topic('algebra', 'maths', 'Algebra', ['earlyBird', 'pro']),
    topic('sets', 'maths', 'Sets'),
  ],
  sessions: [
    // 23:30 on March 4 until 01:00 on March 5: only the last hour is within 7 days.
    session('2026-03-05T04:30:00Z', 90, { subjectId: 'maths', topicId: 'algebra' }),
    session('2026-03-07T15:00:00Z', 45, { subjectNameSnapshot: 'Latin' }),
    session('2026-03-07T17:00:00Z', 30, { subjectNameSnapshot: 'Greek' }),
    session('2026-03-10T14:00:00Z', 400, {
      subjectId: 'physics',
      note: '=SUM(A1), "quoted"',
    }),
    session('2026-01-20T05:00:00Z', 900, { subjectId: 'maths' }),
    session('2026-01-20T05:00:00Z', 900, { subjectId: 'maths' }),
  ],
  exams: [exam('Mechanics', '2026-04-01', { subjectId: 'physics' })],
};

function card(page: Page, title: string) {
  // The last match is the innermost one.
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 3, name: title, exact: true }) })
    .last();
}

async function tableRows(page: Page, title: string): Promise<string[]> {
  const section = card(page, title);
  await section.getByText('Show as table').click();
  await expect(section.getByRole('table')).toBeVisible();
  return section.getByRole('table').locator('tbody tr').allInnerTexts();
}

test('is reachable from the navigation and explains missing data', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Analytics' }).first().click();
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(page).toHaveTitle(/analytics.*studyquest/i);
  await expect(page.getByRole('heading', { level: 1, name: 'Analytics' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'No study time yet', exact: true }),
  ).toBeVisible();
  // No range has anything to show.
  await expect(page.getByRole('group', { name: 'Date range' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: /study time/i })).toHaveCount(0);
});

test('shows days, weeks and subjects of the range, with empty days as zero', async ({
  page,
}) => {
  await openWith(page, '/analytics', DATA);
  await page.getByRole('button', { name: '7 days' }).press('Enter');
  await expect(page.getByRole('button', { name: '7 days' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // A gap between the selected button and its focus ring of the same colour.
  await expect(page.getByRole('button', { name: '7 days' })).toHaveCSS(
    'box-shadow',
    /0px 0px 0px 2px.*0px 0px 0px 4px/,
  );

  const daily = await tableRows(page, 'Per day');
  expect(daily.map((row) => row.replace(/\s+/g, ' '))).toEqual([
    'Thu, Mar 5, 2026 1h No',
    'Fri, Mar 6, 2026 0m No',
    'Sat, Mar 7, 2026 1h 15m No',
    'Sun, Mar 8, 2026 0m No',
    'Mon, Mar 9, 2026 0m No',
    'Tue, Mar 10, 2026 6h 40m Yes',
    'Wed, Mar 11, 2026 0m No',
  ]);
  const weekly = await tableRows(page, 'Per week');
  expect(weekly.map((row) => row.replace(/\s+/g, ' '))).toEqual([
    'Mar 2, 2026 2h 15m',
    'Mar 9, 2026 6h 40m',
  ]);
  const subjects = page.getByRole('list', { name: 'Study time by subject' });
  await expect(subjects.getByRole('listitem')).toHaveText([
    /^Physics6h 40m$/,
    /^Maths1h$/,
    /^Latin\s*\(deleted subject\)45m$/,
    /^Greek\s*\(deleted subject\)30m$/,
  ]);
  await expect(page.getByRole('heading', { name: '8h 55m, last 7 days' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Days to review' })).toHaveCount(0);
});

test('shows the past year at a glance, starting with now on a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWith(page, '/analytics', DATA);
  await expect(page.getByText('2 goal days')).toBeVisible();
  const year = page.getByRole('region', { name: 'Study days of the past year' });
  await expect(
    year.getByRole('img', { name: /goal reached on 2 days, 24h 25m in total/ }),
  ).toBeVisible();
  await expect(year.getByText('Mar', { exact: true }).last()).toBeInViewport();
});

test('labels the bars of long ranges with their own dates', async ({ page }) => {
  await openWith(page, '/analytics', DATA);
  const chart = page.getByRole('img', { name: /per day, last 30 days/ });
  const dates = chart.getByText(/^(Feb|Mar) \d+$/);
  await expect(dates.first()).toHaveText('Feb 10');
  await expect(dates.last()).toHaveText('Mar 11');
});

test('longer ranges bring in older days and flag impossible ones', async ({ page }) => {
  await openWith(page, '/analytics', DATA);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const daily = await tableRows(page, 'Per day');
  expect(daily).toHaveLength(51); // January 20 to March 11
  expect(daily[0]).toMatch(/Jan 20, 2026\s+15h\s+Yes/);
  await expect(card(page, 'Days to review')).toContainText('Jan 20, 2026: 30h recorded');
});

test('shows the checkpoints of every topic, whatever the range', async ({ page }) => {
  await openWith(page, '/analytics', { subjects: DATA.subjects, topics: DATA.topics });
  await expect(page.getByRole('heading', { name: /No study time/ })).toBeVisible();
  const table = page.getByRole('table', { name: /Maths/ });
  await expect(table).toContainText('25% complete');
  await expect(table.getByRole('row', { name: /^Algebra/ }).getByRole('cell')).toHaveText(
    ['Done', 'Not done', 'Not done', 'Done'],
  );
  await expect(table.getByRole('row', { name: /^Sets/ }).getByRole('cell')).toHaveText([
    'Not done',
    'Not done',
    'Not done',
    'Not done',
  ]);
});

test('exports everything as CSV without any network request', async ({ page }) => {
  await openWith(page, '/analytics', DATA);
  await expect(card(page, 'Per day')).toBeVisible();
  // Production builds prefetch the pages behind visible links; let that finish.
  await page.waitForLoadState('networkidle');
  await page.context().setOffline(true);

  const requests: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  const downloading = page.waitForEvent('download');
  const exportCsv = page.getByRole('button', { name: 'Export CSV' });
  await exportCsv.click();
  const download = await downloading;
  await expect(exportCsv).not.toHaveAttribute('aria-disabled');
  await expect(exportCsv).toBeFocused();
  expect(download.suggestedFilename()).toBe('studyquest-export-2026-03-11.csv');
  expect(requests).toEqual([]);

  const file = await readFile(await download.path(), 'utf8');
  expect(file.startsWith('\uFEFF')).toBe(true);
  expect(file).toContain(`"'=SUM(A1), ""quoted"""`);
  const records = readRecords(file.slice(1));
  const count = (type: string) => records.filter((r) => r.recordType === type).length;
  expect([count('session'), count('daily_total'), count('exam')]).toEqual([6, 5, 1]);
  expect(records.find((r) => r.topic === 'Algebra')).toMatchObject({
    date: '2026-03-04',
    durationMinutes: '90',
    subject: 'Maths',
  });
  expect(records.find((r) => r.date === '2026-03-10' && r.totalMinutes)).toMatchObject({
    totalMinutes: '400',
    qualifyingDay: 'yes',
  });
  expect(records.find((r) => r.recordType === 'exam')).toMatchObject({
    date: '2026-04-01',
    examTitle: 'Mechanics',
    subject: 'Physics',
  });
  expect(records.some((r) => r.note === '=SUM(A1), "quoted"')).toBe(true);
});

for (const theme of ['light', 'dark'] as const) {
  test(`is accessible and fits a phone in the ${theme} theme`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWith(page, '/analytics', { ...DATA, preferences: preferences(theme) });
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await expect(
      page.getByRole('img', { name: /per day, last 30 days\. Total .*highest 6h 40m/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    const { violations } = await new AxeBuilder({ page }).include('main').analyze();
    expect(violations).toEqual([]);
  });
}

test('an empty range is not the same as no data at all', async ({ page }) => {
  await openWith(page, '/analytics', {
    sessions: [session('2025-12-01T14:00:00Z', 60)],
  });
  await expect(
    page.getByRole('heading', { name: 'No study time in the last 30 days' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(card(page, 'By subject')).toContainText('1h');
});

test('checkpoints are a compact list on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWith(page, '/analytics', { subjects: DATA.subjects, topics: DATA.topics });
  const maths = page.getByRole('region', { name: /^Maths/ });
  await expect(maths.getByRole('table')).toHaveCount(0);
  await expect(maths.getByRole('listitem').filter({ hasText: 'Algebra' })).toContainText(
    '2 of 4 checkpoints done',
  );
});
