import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { AppEnv } from '../types/env.ts';
import { CSRF_COOKIE, setCsrfCookie } from '../utils/cookies.ts';
import { createSignedToken, verifySignedToken } from '../utils/crypto.ts';
import { ApiError } from '../utils/errors.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function requireSecret(c: Context<AppEnv>): string {
  const secret = c.env.SESSION_SECRET;
  if (!secret) {
    console.error('[csrf] SESSION_SECRET is not configured');
    throw new ApiError('SERVICE_UNAVAILABLE');
  }
  return secret;
}

/**
 * Signed double submit: the X-CSRF-Token header must equal the sq_csrf cookie, and
 * the token must carry our signature so a planted cookie is not enough.
 */
export const csrf: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (SAFE_METHODS.has(c.req.method)) return next();

  const secret = requireSecret(c);
  const cookie = getCookie(c, CSRF_COOKIE);
  const header = c.req.header('X-CSRF-Token');
  if (!cookie || cookie !== header || !verifySignedToken(secret, cookie)) {
    throw new ApiError('CSRF_INVALID');
  }
  return next();
};

/**
 * Returns the caller's CSRF token, setting the cookie. A still-valid token is kept
 * so that opening a second tab does not invalidate the token the first one holds.
 */
export function issueCsrfToken(c: Context<AppEnv>): string {
  const secret = requireSecret(c);
  const existing = getCookie(c, CSRF_COOKIE);
  const token =
    existing && verifySignedToken(secret, existing)
      ? existing
      : createSignedToken(secret);
  setCsrfCookie(c, token);
  return token;
}
