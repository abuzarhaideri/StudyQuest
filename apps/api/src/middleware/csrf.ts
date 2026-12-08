/**
 * CSRF protection middleware (design §Security Design, Requirement 13.6).
 *
 * Uses the double-submit cookie pattern:
 *   - `sq_csrf` cookie — a non-HttpOnly cookie set by the server so the
 *     client JS can read and forward its value.
 *   - `X-CSRF-Token` request header — must match the cookie value exactly.
 *
 * Additionally verifies that the Origin header (when present) belongs to
 * the ALLOWED_ORIGINS allowlist.
 *
 * Exempt methods: GET, HEAD, OPTIONS.
 * State-changing methods (POST, PUT, PATCH, DELETE) are checked.
 * Returns 403 on any CSRF mismatch.
 */
import type { Context, MiddlewareHandler, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Env } from '../types/env.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function getAllowedOrigins(env: Env): Set<string> {
  const raw = env.ALLOWED_ORIGINS ?? '';
  return new Set(
    raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );
}

export const csrfMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (
  c: Context<{ Bindings: Env }>,
  next: Next,
) => {
  if (SAFE_METHODS.has(c.req.method)) {
    return next();
  }

  // Origin check — if the Origin header is present, it must be allowed.
  const origin = c.req.header('Origin');
  if (origin) {
    const allowed = getAllowedOrigins(c.env);
    if (!allowed.has(origin)) {
      return c.json(
        { ok: false, code: 'FORBIDDEN', message: 'Origin not allowed' },
        403,
      );
    }
  }

  // Double-submit cookie check.
  const cookieToken = getCookie(c, 'sq_csrf');
  const headerToken = c.req.header('X-CSRF-Token');

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return c.json(
      { ok: false, code: 'CSRF_INVALID', message: 'CSRF token mismatch' },
      403,
    );
  }

  return next();
};
