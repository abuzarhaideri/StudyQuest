import type { ApiErrorCode } from '@studyquest/shared';

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503;

const DEFAULTS: Record<ApiErrorCode, { status: ErrorStatus; message: string }> = {
  VALIDATION_ERROR: { status: 400, message: 'The request is not valid.' },
  UNAUTHENTICATED: { status: 401, message: 'Sign in to continue.' },
  INVALID_CREDENTIALS: { status: 401, message: 'Incorrect username or password.' },
  USERNAME_TAKEN: { status: 409, message: 'That username is already taken.' },
  INVALID_JOIN_CODE: { status: 404, message: 'That join code is not valid.' },
  INVALID_SUMMARY: { status: 400, message: 'The daily summary is not valid.' },
  SUBMISSION_LIMIT_EXCEEDED: {
    status: 429,
    message: 'Daily submission limit reached. Try again tomorrow.',
  },
  RATE_LIMITED: { status: 429, message: 'Too many requests. Try again shortly.' },
  CSRF_INVALID: { status: 403, message: 'The security token is missing or invalid.' },
  FORBIDDEN: { status: 403, message: 'You are not allowed to do that.' },
  NOT_FOUND: { status: 404, message: 'Not found.' },
  CONFLICT: { status: 409, message: 'That conflicts with the current state.' },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: 'The service is temporarily unavailable. Try again shortly.',
  },
  INTERNAL_ERROR: { status: 500, message: 'Something went wrong on our side.' },
};

interface ApiErrorOptions {
  message?: string;
  status?: ErrorStatus;
  fields?: Record<string, string>;
  retryAfterSeconds?: number;
}

/**
 * Throw this from any route, service or middleware to produce the standard error
 * envelope. The message is sent to the client, so it must never carry internals.
 */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: ErrorStatus;
  readonly fields: Record<string, string> | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(code: ApiErrorCode, options: ApiErrorOptions = {}) {
    super(options.message ?? DEFAULTS[code].message);
    this.name = 'ApiError';
    this.code = code;
    this.status = options.status ?? DEFAULTS[code].status;
    this.fields = options.fields;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
