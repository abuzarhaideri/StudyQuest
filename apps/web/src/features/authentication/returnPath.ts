const DEFAULT_PATH = '/leaderboard';
const BASE = 'http://studyquest.invalid';

/**
 * Where to go after signing in, from the untrusted `?next=` parameter. Only paths
 * within this app are allowed; anything else becomes the leaderboard.
 */
export function safeReturnPath(next: string | null): string {
  if (!next?.startsWith('/')) return DEFAULT_PATH;
  let url: URL;
  try {
    // Parsed the way the browser will: "/\evil.com" and "/<tab>/evil.com" are
    // addresses of another site.
    url = new URL(next, BASE);
  } catch {
    return DEFAULT_PATH;
  }
  if (url.origin !== BASE || url.pathname.startsWith('//')) return DEFAULT_PATH;
  if (/^\/(login|register)\/?$/.test(url.pathname)) return DEFAULT_PATH;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function withReturnPath(page: '/login' | '/register', next: string): string {
  return `${page}?next=${encodeURIComponent(next)}`;
}
