/**
 * Rate-limiting middleware using the Cloudflare Workers Rate Limiting API
 * binding (design §Security Design, Requirement 13.5).
 *
 * Uses the `RATE_LIMIT` binding declared in wrangler.toml.
 * If the binding is unavailable (local dev without the binding configured),
 * the middleware fails OPEN — the request proceeds — with a console warning.
 * This avoids crashing the app in local/test environments.
 *
 * Returns 429 with a `Retry-After: 60` header when the limit is exceeded.
 */
import type { Context, MiddlewareHandler, Next } from 'hono';
import type { Env } from '../types/env.ts';

export function rateLimitMiddleware(
  key: (c: Context<{ Bindings: Env }>) => string,
): MiddlewareHandler<{ Bindings: Env }> {
  return async (c: Context<{ Bindings: Env }>, next: Next) => {
    const limiter = c.env.RATE_LIMIT;

    if (!limiter) {
      // Fail open: binding absent in local/test environments.
      console.warn(
        '[rateLimit] RATE_LIMIT binding unavailable — skipping rate limit check',
      );
      return next();
    }

    const rateLimitKey = key(c);

    let outcome: { success: boolean };
    try {
      outcome = await limiter.limit({ key: rateLimitKey });
    } catch (err) {
      // Fail open on unexpected errors (e.g., binding misconfiguration).
      console.warn('[rateLimit] Rate limit check failed, failing open:', err);
      return next();
    }

    if (!outcome.success) {
      c.res = new Response(
        JSON.stringify({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many requests',
        }),
        {
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '60',
          },
        },
      );
      return;
    }

    return next();
  };
}
