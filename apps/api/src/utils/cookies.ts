import type { Context } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from '../types/env.ts';

export const SESSION_COOKIE = 'sq_session';
export const CSRF_COOKIE = 'sq_csrf';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function attributes(c: Context<AppEnv>) {
  return {
    path: '/',
    sameSite: 'Lax' as const,
    secure: c.env.ENVIRONMENT !== 'development',
  };
}

export function setSessionCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    ...attributes(c),
    httpOnly: true,
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { ...attributes(c), httpOnly: true });
}

/** Readable by page scripts on purpose: the client echoes it in X-CSRF-Token. */
export function setCsrfCookie(c: Context<AppEnv>, token: string): void {
  setCookie(c, CSRF_COOKIE, token, {
    ...attributes(c),
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearCsrfCookie(c: Context<AppEnv>): void {
  deleteCookie(c, CSRF_COOKIE, attributes(c));
}
