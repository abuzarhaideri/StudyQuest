import { scrypt } from '@noble/hashes/scrypt.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * Turns a password into the key that is sent instead of it.
 *
 * This is the slow step that makes a stolen database useless for guessing passwords.
 * It runs in the browser because the free hosting plan allows the server 10 ms per
 * request. The server never sees the password, and stores only a keyed hash of the key
 * (apps/api/src/utils/crypto.ts), so what it stores cannot be used to sign in.
 *
 * Changing anything here locks every existing account out.
 */
const COST = { N: 2 ** 14, r: 8, p: 5, dkLen: 32 };
const SALT_PREFIX = 'studyquest-password-v1:';

/** `username` in the form the server stores it. The result is 43 base64url characters. */
export function computePasswordKey(username: string, password: string): string {
  // Keyboards produce accented letters in different ways; NFC makes them equal.
  const key = scrypt(
    utf8ToBytes(password.normalize('NFC')),
    // Usernames are unique, so every account has a salt of its own.
    utf8ToBytes(SALT_PREFIX + username),
    COST,
  );
  return btoa(String.fromCharCode(...key))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}
