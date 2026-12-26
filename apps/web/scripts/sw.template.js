/**
 * StudyQuest service worker (Requirements 12.2, 12.5-12.7).
 *
 * scripts/build-sw.mjs fills in CONFIG after `next build` and writes out/sw.js.
 *   buildId  names the cache, so every build has its own
 *   pages    static routes, stored as HTML and as the data file that links load
 *   assets   /_next/static files, icons and the manifest
 */
const CONFIG = '__SW_CONFIG__';

const CACHE_PREFIX = 'studyquest-';
const CACHE_NAME = CACHE_PREFIX + CONFIG.buildId;
// The data of /exams is at /exams.txt, that of / at /index.txt.
const DATA = new Map(
  CONFIG.pages.map((page) => [page === '/' ? '/index.txt' : `${page}.txt`, page]),
);
const ASSETS = new Set(CONFIG.assets);
const NETWORK_TIMEOUT_MS = 3000;
// After one timeout the connection is assumed to stay bad for a while, so a page
// change does not wait the full time again for each of its requests.
const STALLED_TIMEOUT_MS = 500;
const STALLED_PERIOD_MS = 30_000;
let stalledUntil = 0;

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

// A new worker waits until the user accepts the update prompt.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never touched, so never cached: writes, other origins and the API.
  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/v1' || url.pathname.startsWith('/v1/')) return;

  const pageOfData = DATA.get(url.pathname);
  if (request.mode === 'navigate') {
    // Next.js opens the data file itself when loading it failed.
    if (pageOfData) event.respondWith(Response.redirect(pageOfData));
    else event.respondWith(respondFromNetwork(request, url.pathname, '/offline'));
  } else if (pageOfData) {
    event.respondWith(respondFromNetwork(request, url.pathname));
  } else if (ASSETS.has(url.pathname)) {
    event.respondWith(respondWithAsset(request, url.pathname));
  }
});

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all([
    // Checked with the server, in case the browser remembers an older answer.
    cache.addAll(CONFIG.assets.map((path) => new Request(path, { cache: 'no-cache' }))),
    cache.addAll(
      [...CONFIG.pages, ...DATA.keys()].map(
        (path) => new Request(path, { cache: 'reload' }),
      ),
    ),
  ]);
}

/** The stored copy for a path. Pages read the query string themselves. */
async function storedCopy(pathname) {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(pathname, { ignoreVary: true });
}

function fetchWithTimeout(request) {
  const limit = Date.now() < stalledUntil ? STALLED_TIMEOUT_MS : NETWORK_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stalledUntil = Date.now() + STALLED_PERIOD_MS;
      reject(new Error('Timed out'));
    }, limit);
    fetch(request)
      .then((response) => {
        stalledUntil = 0;
        resolve(response);
      }, reject)
      .finally(() => clearTimeout(timer));
  });
}

/** Network first; the stored copy when the network fails, stalls or answers 5xx. */
async function respondFromNetwork(request, pathname, substitute) {
  const stored = await storedCopy(pathname);
  try {
    // Without a stored copy a slow answer is still better than none.
    const response = await (stored ? fetchWithTimeout(request) : fetch(request));
    return stored && response.status >= 500 ? stored : response;
  } catch {
    return stored ?? (substitute && (await storedCopy(substitute))) ?? Response.error();
  }
}

/** Asset URLs contain a content hash, so a stored copy is never out of date. */
async function respondWithAsset(request, pathname) {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(pathname, { ignoreVary: true })) ?? fetch(request);
}
