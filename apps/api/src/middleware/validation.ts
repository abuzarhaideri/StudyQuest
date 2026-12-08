/**
 * Validation middleware helpers (Requirement 13.3).
 *
 * Re-exports `zValidator` from @hono/zod-validator so route files
 * import it from one place. The standard error envelope is defined
 * here and used by all Zod validation failures.
 */
export { zValidator } from '@hono/zod-validator';

/** Standard error envelope returned for all validation and API errors. */
export interface ErrorEnvelope {
  ok: false;
  code: string;
  message: string;
}
