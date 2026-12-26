import { describe, expect, it } from 'vitest';
import {
  safeReturnPath,
  withReturnPath,
} from '../../../apps/web/src/features/authentication/returnPath';

describe('safeReturnPath', () => {
  it.each(['/', '/settings', '/groups/detail?id=a%2Fb&x=1#top', '/leaderboard'])(
    'keeps the internal path %s',
    (path) => {
      expect(safeReturnPath(path)).toBe(path);
      const link = withReturnPath('/login', path);
      expect(safeReturnPath(new URLSearchParams(link.split('?')[1]).get('next'))).toBe(
        path,
      );
    },
  );

  it.each([
    null,
    '',
    'settings',
    'https://evil.example/',
    '//evil.example/',
    '///evil.example/',
    '/\\evil.example/',
    '/\t/evil.example/',
    '/\n/evil.example/',
    '/.//evil.example/',
    '/x/..//evil.example/',
    'javascript:alert(1)',
    ' /settings',
    '/login',
    '/login?next=/login',
    '/register/',
  ])('replaces %j', (next) => {
    expect(safeReturnPath(next)).toBe('/leaderboard');
  });

  it('never yields an address the browser would take for another site', () => {
    for (const next of ['/@evil.example', '/%2F/evil.example', '/;//evil.example']) {
      const url = new URL(safeReturnPath(next), 'https://app.example');
      expect(url.origin).toBe('https://app.example');
    }
  });
});
