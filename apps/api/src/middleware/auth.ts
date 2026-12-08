/**
 * Authentication middleware (design §Security Design, Requirements 1.4, 1.8).
 *
 * Extracts the session token from the HttpOnly `sq_session` cookie,
 * hashes it with SHA-256 (the same algorithm used at session creation),
 * and looks up the hash in the D1 `auth_sessions` table using a
 * parameterized query.
 *
 * Attaches `userId` to the Hono context variables on success.
 * Returns 401 without leaking whether the token exists when invalid.
 *
 * Export `requireAuth` as the named middleware for protected routes.
 */
import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Env } from '../types/env.ts';
import { queryFirst } from '../utils/sql.ts';

export type AuthVariables = {
  userId: string;
};

type AuthContext = Context<{ Bindings: Env; Variables: AuthVariables }>;

/** SHA-256 hex digest using the Web Crypto API available in Workers. */
async function sha256Hex(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface SessionRow {
  user_id: string;
  expires_at: string;
}

export const requireAuth: MiddlewareHandler<{
  Bindings: Env;
  Variables: AuthVariables;
}> = async (c: AuthContext, next: Next) => {
  const token = getCookie(c, 'sq_session');

  if (!token) {
    return c.json(
      { ok: false, code: 'UNAUTHENTICATED', message: 'Authentication required' },
      401,
    );
  }

  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();

  const session = await queryFirst<SessionRow>(
    c.env.DB,
    'SELECT user_id, expires_at FROM auth_sessions WHERE token_hash = ? AND expires_at > ?',
    [tokenHash, now],
  );

  if (!session) {
    return c.json(
      { ok: false, code: 'UNAUTHENTICATED', message: 'Authentication required' },
      401,
    );
  }

  c.set('userId', session.user_id);
  return next();
};
