import type { ApiErrorBody } from '@studyquest/shared';
import type { ErrorHandler, NotFoundHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import type { AppEnv } from '../types/env.ts';
import { ApiError } from '../utils/errors.ts';

/**
 * What may be logged about an unexpected error. Messages can quote user input (a
 * JSON syntax error includes a snippet of the body), so only D1's own messages,
 * which name columns but never bound values, are kept.
 */
function describe(error: Error): string {
  const message = error.message.startsWith('D1_ERROR') ? `: ${error.message}` : '';
  const frames = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line));
  return [`${error.name}${message}`, ...frames].join('\n');
}

function toApiError(error: Error): ApiError | null {
  if (error instanceof ApiError) return error;
  // Hono itself raises these, e.g. 400 for a body that is not JSON.
  if (error instanceof HTTPException && error.status === 400) {
    return new ApiError('VALIDATION_ERROR', {
      message: 'The request body is not valid JSON.',
    });
  }
  return null;
}

export const handleError: ErrorHandler<AppEnv> = (error, c) => {
  let apiError = toApiError(error);
  if (!apiError) {
    // The route pattern, not the path: paths can contain usernames.
    console.error(`[error] ${c.req.method} ${routePath(c)} ${describe(error)}`);
    apiError = new ApiError('INTERNAL_ERROR');
  }
  const { code, message, status, fields, retryAfterSeconds } = apiError;
  if (retryAfterSeconds !== undefined) c.header('Retry-After', String(retryAfterSeconds));
  const body: ApiErrorBody = { error: { code, message, ...(fields && { fields }) } };
  return c.json(body, status);
};

export const handleNotFound: NotFoundHandler<AppEnv> = () => {
  throw new ApiError('NOT_FOUND');
};
