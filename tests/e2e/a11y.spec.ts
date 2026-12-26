import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  NOW,
  TIMEZONE,
  exam,
  openWith,
  preferences,
  session,
  subject,
  topic,
} from './helpers/studyData';

/**
 * WCAG 2.1 AA scans and keyboard operation of every local page and its open states
 * (Requirement 13.7). Pages that need an account are scanned in cloud.spec.ts.
 */

test.use({ timezoneId: TIMEZONE, locale: 'en-US' });

const RECORDS = {
  subjects: [subject('bio', 'Biology'), subject('chem', 'Chemistry')],
  topics: [
    topic('cells', 'bio', 'Cells', ['earlyBird', 'intermediate', 'revisionDone', 'pro']),
    topic('genes', 'bio', 'Genes', ['earlyBird']),
  ],
  sessions: [
    session('2026-03-11T14:00:00Z', 90, { subjectId: 'bio', note: 'Read chapter 3' }),
    session('2026-03-10T14:00:00Z', 400, { subjectId: 'chem' }),
    session('2026-03-09T14:00:00Z', 30),
  ],
  exams: [
    exam('Final', '2026-03-20', { subjectId: 'bio', note: 'Room 4' }),
    exam('Old quiz', '2026-02-01'),
  ],
};

async function scan(page: Page, state: string) {
  await expect(page.getByText(/^Loading/)).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const found = violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(' | ')}`,
  );
  expect(found, state).toEqual([]);
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name }).first();

/** Each page with the ways to open what it hides at first. */
const STATES: Record<string, Record<string, (page: Page) => Promise<void>>> = {
  '/': {
    'adding a topic': (page) => button(page, 'Add topic').click(),
    'adding a subject': (page) => button(page, 'Add subject').click(),
  },
  '/sessions': {
    'adding, with an error': async (page) => {
      await button(page, 'Add session').click();
      const form = page.getByRole('form');
      await form.getByLabel('Date').fill('2030-01-01');
      await form.getByRole('button', { name: 'Add session' }).click();
      await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
    },
    editing: (page) => button(page, /^Edit session on/).click(),
    deleting: (page) => button(page, /^Delete session on/).click(),
  },
  '/subjects': {
    'editing a subject': (page) => button(page, 'Edit subject Biology').click(),
    'deleting a subject': (page) => button(page, 'Delete subject Biology').click(),
  },
  '/subjects/detail#bio': {
    'editing the subject': (page) => button(page, 'Edit subject').click(),
    'adding a topic': (page) => button(page, 'Add topic').click(),
  },
  '/subjects/detail#bio/cells': {
    'editing a topic': (page) => button(page, 'Edit topic Cells').click(),
    'deleting a topic': (page) => button(page, 'Delete topic Cells').click(),
  },
  '/focus': {
    running: (page) => button(page, /^Start \d+-minute timer$/).click(),
    // The timer of the state before is still running.
    paused: async (page) => {
      await button(page, 'Pause timer').click();
      await expect(button(page, 'Resume timer')).toBeVisible();
    },
  },
  '/exams': {
    adding: (page) => button(page, 'Add exam').click(),
    editing: (page) => button(page, 'Edit exam Final').click(),
    deleting: (page) => button(page, 'Delete exam Final').click(),
  },
  '/analytics': {},
  '/profile': {},
  '/settings': {
    'confirming a deletion': async (page) => {
      await page.getByRole('checkbox', { name: 'Everything' }).check();
      await button(page, 'Delete selected data').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  '/offline': {},
  '/no-such-page': {},
};

for (const theme of ['light', 'dark'] as const) {
  for (const [path, states] of Object.entries(STATES)) {
    test(`${path} passes axe in the ${theme} theme`, async ({ page }) => {
      await page.clock.install({ time: NOW });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openWith(page, path, { ...RECORDS, preferences: preferences(theme) });
      await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await scan(page, 'as opened');
      for (const [state, open] of Object.entries(states)) {
        await page.goto(path);
        // Going to the same address with a fragment does not load the page again.
        await page.reload();
        await open(page);
        await scan(page, state);
      }
    });
  }
}

for (const path of Object.keys(STATES)) {
  test(`every control of ${path} can be reached and seen by keyboard`, async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    // Focus styles that fade in would look like missing ones at first.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openWith(page, path, RECORDS);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);

    // Finds the stops of the Tab key and keeps their looks without focus. Radio buttons
    // with one name are a single stop.
    const expected = await page.evaluate(() => {
      const look = (element: HTMLElement) =>
        [element, element.closest('label') ?? element]
          .map((target) => getComputedStyle(target))
          .map((style) => [style.outline, style.boxShadow, style.borderColor].join())
          .join();
      const plain = new Map<HTMLElement, string>();
      const stops = new Set<string>();
      const selector = 'a[href], button, input, select, textarea, [tabindex="0"]';
      for (const element of Array.from(
        document.querySelectorAll<HTMLElement>(selector),
      )) {
        const disabled = element.matches(':disabled');
        if (disabled || element.tabIndex < 0 || !element.checkVisibility()) continue;
        const isRadio = element instanceof HTMLInputElement && element.type === 'radio';
        element.dataset.stop = isRadio ? `radio ${element.name}` : `stop ${stops.size}`;
        stops.add(element.dataset.stop);
        plain.set(element, look(element));
      }
      Object.assign(window, {
        looksFocused: (element: HTMLElement) => look(element) !== plain.get(element),
      });
      return [...stops];
    });
    expect(expected.length).toBeGreaterThan(3);

    const reached = new Map<string, string>();
    const seen = new Set<string>();
    // Date and time fields take several presses each.
    const presses = expected.length + 5 * (1 + (await page.locator('input').count()));
    for (let i = 0; i < presses && reached.size < expected.length; i++) {
      await page.keyboard.press('Tab');
      const stop = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element?.dataset.stop) return null;
        const { looksFocused } = window as unknown as {
          looksFocused: (element: HTMLElement) => boolean;
        };
        return {
          id: element.dataset.stop,
          html: element.outerHTML.slice(0, 120),
          visible: looksFocused(element),
        };
      });
      if (!stop) continue;
      reached.set(stop.id, stop.html);
      if (stop.visible) seen.add(stop.id);
    }
    expect(expected.filter((id) => !reached.has(id))).toEqual([]);
    // Once is enough: the calendar button inside a date field has a ring of its own.
    const unseen = [...reached].filter(([id]) => !seen.has(id));
    expect(unseen.map(([, html]) => html)).toEqual([]);
  });
}

test('the skip link leads past the navigation', async ({ page }) => {
  await page.goto('/sessions');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

test('a dialog keeps the focus and gives it back', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await openWith(page, '/exams', RECORDS);
  const opener = button(page, 'Delete exam Final');
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('an open topic passes axe on a phone, where it replaces the list', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openWith(page, '/subjects/detail#bio/cells', RECORDS);
  await expect(page.getByRole('heading', { name: 'Cells' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Biology');
  await scan(page, 'open topic');
});

test('radio buttons show the focus in contrast themes', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openWith(page, '/focus', RECORDS);
  const radio = page.getByRole('radio', { name: '30 minutes' });
  await expect(radio).toBeChecked();
  await radio.focus();
  await page.keyboard.press('ArrowRight');
  const label = page.locator('label').filter({ has: page.locator(':focus') });
  await expect(label).toHaveCSS('outline-style', 'solid');
});
