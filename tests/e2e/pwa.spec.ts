import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base, type Page } from '@playwright/test';

/**
 * Installation, offline use and updates (Requirements 12.1-12.7).
 *
 * The exported site is served from a small server in this file, so that a test can
 * publish a new version of the service worker without touching the build.
 */

const outDir = fileURLToPath(new URL('../../apps/web/out', import.meta.url));
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

interface Site {
  url: string;
  /** Served as /sw.js. Assign it to publish a new version. */
  worker: string;
}

/** Answers like Cloudflare: /exams is exams.html, and unknown addresses are 404.html. */
async function startSite(): Promise<{ site: Site; server: Server }> {
  const site: Site = {
    url: '',
    worker: await readFile(join(outDir, 'sw.js'), 'utf8'),
  };
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    const path = pathname === '/' ? '/index' : decodeURIComponent(pathname);
    const file = extname(path) ? path : `${path}.html`;
    const body =
      path === '/sw.js'
        ? site.worker
        : await readFile(join(outDir, file)).catch(() => undefined);
    const type = body === undefined ? '.html' : extname(file);
    response.writeHead(body === undefined ? 404 : 200, {
      'Content-Type': TYPES[type] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    response.end(body ?? (await readFile(join(outDir, '404.html'))));
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  site.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  return { site, server };
}

const test = base.extend<object, { site: Site }>({
  site: [
    async ({}, use) => {
      const { site, server } = await startSite();
      await use(site);
      server.closeAllConnections();
      server.close();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ site }, use) => use(site.url),
});

const LOCAL_ROUTES: [path: string, heading: string | RegExp][] = [
  ['/', 'Welcome to StudyQuest'],
  ['/sessions', /sessions/i],
  ['/subjects', 'Subjects'],
  ['/focus', /left today/],
  ['/exams', /exams/i],
  ['/analytics', /analytics/i],
  ['/profile', 'Your profile'],
  ['/settings', 'Settings'],
];

/** Opens the app and waits until the service worker controls the page. */
async function openInstalled(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

async function cachedUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      urls.push(...(await cache.keys()).map((request) => request.url));
    }
    return urls;
  });
}

test('the manifest and icons make the app installable', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.json',
  );
  const appleIcon = await page
    .locator('link[rel="apple-touch-icon"]')
    .getAttribute('href');

  const manifest = await (await request.get('/manifest.json')).json();
  expect(manifest).toMatchObject({
    name: 'StudyQuest',
    start_url: '/',
    scope: '/',
    display: 'standalone',
  });

  const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons;
  expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
    '192x192 any',
    '512x512 any',
    '512x512 maskable',
  ]);
  for (const { src, sizes } of [...icons, { src: appleIcon ?? '', sizes: '180x180' }]) {
    const response = await request.get(src);
    expect(response.headers()['content-type'], src).toBe('image/png');
    const png = await response.body();
    // PNG stores width and height at fixed offsets in its first chunk.
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
  }
});

test('every local page opens offline, directly and through the navigation', async ({
  page,
  context,
}) => {
  await openInstalled(page);
  await context.setOffline(true);

  for (const [path, heading] of LOCAL_ROUTES) {
    await page.goto(path);
    await expect(
      page.getByRole('heading', { name: heading }).first(),
      `direct load of ${path}`,
    ).toBeVisible();
    await expect(page.getByText("You're offline.")).toBeVisible();
  }

  let loads = 0;
  page.on('load', () => loads++);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  for (const [path, heading] of LOCAL_ROUTES) {
    // Linked from Home once there are subjects.
    if (path === '/subjects') continue;
    await nav.locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await expect(
      page.getByRole('heading', { name: heading }).first(),
      `link to ${path}`,
    ).toBeVisible();
  }
  expect(loads, 'links work without loading a whole page').toBe(0);

  // Next.js opens the data file when it could not load it.
  await page.goto('/exams.txt?_rsc=abc');
  await expect(page).toHaveURL('/exams');
  await expect(page.getByRole('heading', { name: /exams/i }).first()).toBeVisible();
});

test('records made offline survive a reload and open on their own page', async ({
  page,
  context,
}) => {
  await openInstalled(page, '/subjects');
  await context.setOffline(true);

  await page
    .getByRole('button', { name: /add subject/i })
    .first()
    .click();
  await page.getByRole('textbox', { name: /subject name/i }).fill('Offline chemistry');
  await page.getByRole('button', { name: /^add subject$/i }).click();
  await page.getByRole('link', { name: /offline chemistry/i }).click();
  await expect(page.getByRole('heading', { name: 'Offline chemistry' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Offline chemistry' })).toBeVisible();
});

test('an address that is not stored shows the offline page', async ({
  page,
  context,
}) => {
  await openInstalled(page);
  await context.setOffline(true);
  await page.goto('/not-stored/anywhere');
  await expect(
    page.getByRole('heading', { name: 'This page needs a connection' }),
  ).toBeVisible();
  await expect(page).toHaveURL('/not-stored/anywhere');

  await page.getByRole('link', { name: 'Go to Home' }).click();
  await expect(
    page.getByRole('heading', { name: 'Welcome to StudyQuest' }),
  ).toBeVisible();

  await page.goto('/not-stored/anywhere');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

test('the connection indicator comes and goes', async ({ page, context }) => {
  await openInstalled(page);
  const notice = page.getByRole('status').filter({ hasText: "You're offline." });
  await expect(notice).toHaveCount(0);
  await context.setOffline(true);
  await expect(notice).toBeVisible();
  await context.setOffline(false);
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'back online' })).toHaveCount(
    1,
  );
});

test('API responses, writes and other addresses never enter a cache', async ({
  page,
  baseURL,
}) => {
  // Answered here so that the responses look as cacheable as they could be.
  await page.context().route(/\/v1\/|\/write$/, (route) =>
    route.fulfill({
      json: { user: { username: 'secret' } },
      headers: { 'Cache-Control': 'public, max-age=3600' },
    }),
  );
  await openInstalled(page);
  const statuses = await page.evaluate(async () => {
    const responses = [
      await fetch('/v1/auth/me'),
      await fetch('/v1/leaderboard/global?limit=50'),
      await fetch('/v1/sync/summary', { method: 'POST', body: '{}' }),
      await fetch('/write', { method: 'POST', body: '{}' }),
    ];
    return responses.map((response) => response.status);
  });
  expect(statuses).toEqual([200, 200, 200, 200]);

  const urls = await cachedUrls(page);
  expect(urls).toContain(`${baseURL}/`);
  const allowed = [
    ...LOCAL_ROUTES.map(([path]) => path),
    '/offline',
    '/subjects/detail',
    '/manifest.json',
  ];
  const unexpected = urls
    .map((url) => new URL(url).pathname)
    // Every page is stored twice: as HTML and as the data that links load.
    .map((path) => path.replace(/(^\/index)?\.txt$/, '') || '/')
    .filter((path) => !/^\/(_next\/static|icons)\//.test(path))
    .filter((path) => !allowed.includes(path))
    // Static account pages are stored too: their HTML holds no user data.
    .filter(
      (path) =>
        !/^\/(login|register|leaderboard|groups|groups\/detail|friends)$/.test(path),
    );
  expect(unexpected).toEqual([]);
});

test('a new version waits for the user and spares a running timer', async ({
  page,
  site,
}) => {
  const buildId = /"buildId": "([^"]+)"/.exec(site.worker)?.[1];
  if (!buildId) throw new Error('No build id in sw.js');
  const cacheNames = () => page.evaluate(() => caches.keys());

  await openInstalled(page, '/focus');
  expect(await cacheNames()).toEqual([`studyquest-${buildId}`]);
  await page
    .getByRole('button', { name: /^start/i })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /pause/i })).toBeVisible();

  let loads = 0;
  page.on('load', () => loads++);
  site.worker = site.worker.replace(buildId, `${buildId}-next`);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.waiting !== null;
  });

  const prompt = page.getByRole('region', { name: 'App update' });
  // Long enough for the prompt to appear if the timer were ignored.
  await page.waitForTimeout(1000);
  await expect(prompt).toBeHidden();

  await page.getByRole('button', { name: /pause/i }).click();
  await expect(prompt).toBeVisible();
  expect(loads).toBe(0);
  expect(await cacheNames()).toContain(`studyquest-${buildId}`);

  await prompt.getByRole('button', { name: 'Reload' }).click();
  await expect.poll(() => loads).toBe(1);
  await expect.poll(cacheNames).toEqual([`studyquest-${buildId}-next`]);
  // The paused run is still there.
  await expect(page.getByRole('button', { name: /resume/i })).toBeVisible();
  await expect(prompt).toBeHidden();
  await page.waitForTimeout(500);
  expect(loads).toBe(1);
});
