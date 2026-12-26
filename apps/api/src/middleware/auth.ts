import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { resolveSession } from '../services/authService.ts';
import type { AppEnv } from '../types/env.ts';
import { SESSION_COOKIE, setSessionCookie } from '../utils/cookies.ts';
import { ApiError } from '../utils/errors.ts';

/**
 * Resolves the session cookie to `c.get('user')` or answers 401. Applied once, in
 * app.ts, to everything that is not explicitly public.
 */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  const session = token ? await resolveSession(c.env.DB, token, c.get('now')()) : null;
  if (!token || !session) throw new ApiError('UNAUTHENTICATED');

  if (session.renewed) setSessionCookie(c, token);
  c.set('user', session.user);
  return next();
};
