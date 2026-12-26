/** The key sent instead of a password (Requirements 1.2, 14.6). */
import { LoginRequest, RegisterRequest } from '@studyquest/shared';
import { describe, expect, it } from 'vitest';
import { computePasswordKey } from '../../../apps/web/src/lib/api/passwordKey';
import { expectedPasswordKey } from '../helpers/passwordKey';

describe('computePasswordKey', () => {
  it('never changes, because that would lock every account out', () => {
    expect(computePasswordKey('alice', 'correct horse battery')).toBe(
      'wtXxgrhMrSDWHkorReK05Sq-XKqY7x3n_7Jvk0CyHgo',
    );
  });

  it.each([
    ['alice', 'correct horse battery'],
    ['bob_2', 'пароль с пробелами 🔑'],
    ['x'.repeat(30), 'y'.repeat(128)],
  ])('is scrypt with the documented cost and salt (%s)', (username, password) => {
    expect(computePasswordKey(username, password)).toBe(
      expectedPasswordKey(username, password),
    );
  });

  it('treats the two ways of writing an accented letter alike', () => {
    expect(computePasswordKey('alice', 'caf\u00e9 au lait')).toBe(
      computePasswordKey('alice', 'cafe\u0301 au lait'),
    );
  });

  it('differs between users with the same password', () => {
    expect(computePasswordKey('alice', 'same password')).not.toBe(
      computePasswordKey('bob', 'same password'),
    );
  });
});

describe('requests', () => {
  const passwordKey = computePasswordKey('alice', 'correct horse battery');
  const login = { username: 'alice', passwordKey };

  it('accept a key, and nothing that is not exactly 32 bytes', () => {
    expect(LoginRequest.safeParse(login).success).toBe(true);
    const wrong = [
      '',
      'short',
      `${passwordKey}A`,
      passwordKey.slice(1),
      `${passwordKey}=`,
    ];
    // The last character of 32 bytes carries 4 bits only.
    for (const key of [...wrong, `${passwordKey.slice(0, -1)}B`]) {
      expect(LoginRequest.safeParse({ ...login, passwordKey: key }).success).toBe(false);
    }
  });

  it('are refused when they carry the password itself', () => {
    const extra = { ...login, password: 'correct horse battery' };
    expect(LoginRequest.safeParse(extra).success).toBe(false);
    expect(RegisterRequest.safeParse({ ...extra, displayName: 'A' }).success).toBe(false);
  });
});
