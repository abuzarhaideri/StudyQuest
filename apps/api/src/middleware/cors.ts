/**
 * CORS middleware (design §Security Design, tech steering §4).
 *
 * Reads the ALLOWED_ORIGINS env variable (comma-separated list of origins).
 * Rejects requests from origins not in the allowlist with 403.
 * Sets Access-Control-Allow-Origin to the matched origin exactly — never `*`.
 * Handles OPTIONS preflight requests with the full set of CORS headers.
 *
 * Requirements: 13.6, tech §4 (explicit CORS configuration, no wildcard).
 */
import type { Context, MiddlewareHandler, Next } from 'hono';
import type { Env } from '../types/env.ts';

/** Parse the ALLOWED_ORIGINS env variable into a Set for O(1) lookup. */
function getAllowedOrigins(env: Env): Set<string> {
  const raw = env.ALLOWED_ORIGINS ?? '';
  return new Set(
    raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );
}

export const corsMiddleware: MiddlewareHandler<{ Bindings: Env }> = async (
  c: Context<{ Bindings: Env }>,
  next: Next,
) => {
  const origin = c.req.header('Origin');
  const allowedOrigins = getAllowedOrigins(c.env);

  // If there's no Origin header the request is same-origin or non-browser;
  // let it through without CORS headers.
  if (!origin) {
    return next();
  }

  if (!allowedOrigins.has(origin)) {
    return c.json(
      { ok: false, code: 'FORBIDDEN', message: 'Origin not allowed' },
      403,
    );
  }

  // OPTIONS preflight — respond immediately without hitting the route handler.
  if (c.req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':
          'Content-Type, X-CSRF-Token, Authorization',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      },
    });
  }

  await next();

  // Attach CORS headers to actual responses.
  c.res.headers.set('Access-Control-Allow-Origin', origin);
  c.res.headers.set('Access-Control-Allow-Credentials', 'true');
  c.res.headers.set('Vary', 'Origin');
};
