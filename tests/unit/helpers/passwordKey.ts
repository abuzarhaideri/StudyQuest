import { scryptSync } from 'node:crypto';

/** What the browser must send for a password, computed with Node's own scrypt. */
export function expectedPasswordKey(username: string, password: string): string {
  return scryptSync(password.normalize('NFC'), `studyquest-password-v1:${username}`, 32, {
    N: 16384,
    r: 8,
    p: 5,
    maxmem: 64 * 1024 * 1024,
  }).toString('base64url');
}
