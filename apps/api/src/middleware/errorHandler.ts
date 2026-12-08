/**
 * Global error handler for the Hono app (Requirement 15.1, design §Error Handling).
 *
 * Catches unhandled errors thrown inside route handlers and middleware.
 * Returns a generic 500 response — never leaks stack traces or internal
 * details to the client (Requirement 13.10).
 *
 * Wire this up with `app.onError(globalErrorHandler)`.
 */
import type { Context } from 'hono';
import type { Env } from '../types/env.ts';

export function globalErrorHandler(
  err: unknown,
  c: Context<{ Bindings: Env }>,
): Response {
  // Log the real error server-side only — never sent to the client.
  console.error('[globalErrorHandler] Unhandled error:', err);

  return c.json(
    {
      ok: false,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
    500,
  );
}
