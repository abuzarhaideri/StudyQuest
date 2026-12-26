import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

export function newId(): string {
  return randomUUID();
}

/** 32 CSPRNG bytes as 43 base64url characters. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

// ─── Signed CSRF tokens: `<nonce>.<HMAC-SHA256(secret, nonce)>` ──────────────

function sign(secret: string, nonce: string): Buffer {
  return createHmac('sha256', secret).update(nonce).digest();
}

export function createSignedToken(secret: string): string {
  const nonce = randomToken();
  return `${nonce}.${sign(secret, nonce).toString('base64url')}`;
}

export function verifySignedToken(secret: string, token: string): boolean {
  const [nonce, signature, ...rest] = token.split('.');
  if (!nonce || !signature || rest.length > 0) return false;
  const expected = sign(secret, nonce);
  const actual = Buffer.from(signature, 'base64url');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ─── Passwords: `v1$<salt>$<HMAC-SHA256(secret, user id, salt, password key)>` ─

/*
 * The browser has already done the slow part (apps/web/src/lib/api/passwordKey.ts) and
 * sends its 32-byte result. That key would open the account, so it is hashed once more
 * before it is stored. With the secret, which is not in the database, a stolen database
 * alone cannot even be used to try passwords; with both, every try still costs the
 * browser's slow computation.
 */
const SCHEME = 'v1';

function keyedHash(
  secret: string,
  userId: string,
  salt: string,
  passwordKey: string,
): Buffer {
  return createHmac('sha256', secret)
    .update(`${SCHEME}$${userId}$${salt}$${passwordKey}`)
    .digest();
}

export function hashPasswordKey(
  secret: string,
  userId: string,
  passwordKey: string,
): string {
  const salt = randomBytes(16).toString('base64url');
  const hash = keyedHash(secret, userId, salt, passwordKey);
  return `${SCHEME}$${salt}$${hash.toString('base64url')}`;
}

export function verifyPasswordKey(
  secret: string,
  userId: string,
  passwordKey: string,
  stored: string,
): boolean {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== SCHEME || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = keyedHash(secret, userId, salt, passwordKey);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
