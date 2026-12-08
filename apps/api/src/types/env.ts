/**
 * Cloudflare Worker bindings and environment variable types.
 *
 * D1Database and RateLimit are declared globally by @cloudflare/workers-types.
 * We reference them by name so the types resolve at compile time when
 * "types": ["@cloudflare/workers-types/experimental"] is set in tsconfig.
 *
 * SESSION_SECRET and ALLOWED_ORIGINS are plain string environment variables
 * stored in Cloudflare secret config — never committed to source.
 */
export interface Env {
  /** Cloudflare D1 database binding (design §3.2). */
  DB: D1Database;
  /**
   * Workers Rate Limiting API binding (wrangler.toml: unsafe.bindings ratelimit).
   * Optional at runtime — rateLimit middleware fails open if unavailable.
   */
  RATE_LIMIT: RateLimit;
  /**
   * Secret used for CSRF token validation.
   * Set via `wrangler secret put SESSION_SECRET`; never hardcoded.
   */
  SESSION_SECRET: string;
  /**
   * Comma-separated list of allowed CORS origins, e.g.
   * "https://studyquest.pages.dev,https://localhost:3000".
   * Set as a Cloudflare secret or environment variable; never hardcoded.
   */
  ALLOWED_ORIGINS: string;
}
