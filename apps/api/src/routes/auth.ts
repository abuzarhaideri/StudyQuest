import {
  LoginRequest,
  RegisterRequest,
  type AccountResponse,
  type CsrfResponse,
} from '@studyquest/shared';
import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { issueCsrfToken } from '../middleware/csrf.ts';
import { rateLimit } from '../middleware/rateLimit.ts';
import { validate } from '../middleware/validation.ts';
import { login, logout, register } from '../services/authService.ts';
import type { AppEnv } from '../types/env.ts';
import {
  clearSessionCookie,
  SESSION_COOKIE,
  setSessionCookie,
} from '../utils/cookies.ts';
import { ApiError } from '../utils/errors.ts';

function requirePasswordSecret(c: Context<AppEnv>): string {
  const secret = c.env.PASSWORD_SECRET;
  if (!secret) {
    console.error('[auth] PASSWORD_SECRET is not configured');
    throw new ApiError('SERVICE_UNAVAILABLE');
  }
  return secret;
}

/** The only /v1 routes reachable without a session. Mounted ahead of requireAuth. */
export const publicAuthRouter = new Hono<AppEnv>()
  .get('/csrf', rateLimit('read'), (c) =>
    c.json<CsrfResponse>({ csrfToken: issueCsrfToken(c) }),
  )
  .post('/register', rateLimit('auth'), validate('json', RegisterRequest), async (c) => {
    const { user, token } = await register(
      c.env.DB,
      requirePasswordSecret(c),
      c.req.valid('json'),
      c.get('now')(),
    );
    setSessionCookie(c, token);
    return c.json<AccountResponse>({ user }, 201);
  })
  .post('/login', rateLimit('auth'), validate('json', LoginRequest), async (c) => {
    const { user, token } = await login(
      c.env.DB,
      requirePasswordSecret(c),
      c.req.valid('json'),
      c.get('now')(),
    );
    setSessionCookie(c, token);
    return c.json<AccountResponse>({ user });
  })
  // Public so that signing out with an expired session still clears the cookie.
  .post('/logout', rateLimit('write'), async (c) => {
    const token = getCookie(c, SESSION_COOKIE);
    if (token) await logout(c.env.DB, token);
    clearSessionCookie(c);
    return c.body(null, 204);
  });

export const authRouter = new Hono<AppEnv>().get('/me', rateLimit('read'), (c) =>
  c.json<AccountResponse>({ user: c.get('user') }),
);
