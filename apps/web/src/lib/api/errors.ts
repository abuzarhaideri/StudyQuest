/**
 * One error type for every failed API call (Requirement 15.1), and the one place
 * that turns error codes into text for the user.
 */
import type { ApiErrorCode } from '@studyquest/shared';

/** Failures that never reached the API, in addition to the codes it answers with. */
export type ClientErrorCode = 'NETWORK_ERROR' | 'NOT_CONFIGURED';
export type CloudErrorCode = ApiErrorCode | ClientErrorCode;

interface ApiErrorDetails {
  /** HTTP status, or null when no response arrived. */
  status?: number | null;
  /** The API's own explanation, written for users. */
  serverMessage?: string | null;
  fields?: Record<string, string>;
  retryAfterMs?: number | null;
}

export class ApiError extends Error {
  readonly status: number | null;
  readonly serverMessage: string | null;
  readonly fields: Record<string, string>;
  readonly retryAfterMs: number | null;

  constructor(
    readonly code: CloudErrorCode,
    { status, serverMessage, fields, retryAfterMs }: ApiErrorDetails = {},
  ) {
    super(serverMessage ?? code);
    this.name = 'ApiError';
    this.status = status ?? null;
    this.serverMessage = serverMessage ?? null;
    this.fields = fields ?? {};
    this.retryAfterMs = retryAfterMs ?? null;
  }
}

const MESSAGES: Record<CloudErrorCode, string> = {
  NETWORK_ERROR:
    'StudyQuest could not reach the server. Check your connection and try again.',
  NOT_CONFIGURED: 'Online features are not available in this version of StudyQuest.',
  VALIDATION_ERROR: 'Some of what you entered is not valid. Check it and try again.',
  UNAUTHENTICATED: 'You are signed out. Sign in again to continue.',
  INVALID_CREDENTIALS:
    'That username and password do not match. Check both and try again.',
  USERNAME_TAKEN: 'That username is already taken. Choose another one.',
  INVALID_JOIN_CODE:
    'No group has that join code. Check it with the group owner, who may have made a new one.',
  INVALID_SUMMARY: 'The server did not accept the study total for one of your days.',
  SUBMISSION_LIMIT_EXCEEDED:
    'You have reached the daily limit for updates. The rest is sent tomorrow.',
  RATE_LIMITED: 'That was too many requests in a short time.',
  CSRF_INVALID:
    'A security check failed. Allow cookies for this site, reload the page and try again.',
  FORBIDDEN: 'You are not allowed to do that.',
  NOT_FOUND: 'That no longer exists, or you do not have access to it.',
  CONFLICT: 'That does not fit the current state. Reload the page and try again.',
  SERVICE_UNAVAILABLE:
    'The server is not available right now. Try again in a few minutes.',
  INTERNAL_ERROR: 'Something went wrong on the server. Try again in a few minutes.',
};

/** These codes cover several situations, so what the API says is more precise. */
const SERVER_KNOWS_BETTER: readonly CloudErrorCode[] = [
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
];

function waitText(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export function apiErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return MESSAGES.INTERNAL_ERROR;
  if (error.code === 'RATE_LIMITED') {
    return `${MESSAGES.RATE_LIMITED} Wait ${waitText(error.retryAfterMs ?? 60_000)} and try again.`;
  }
  if (error.code === 'VALIDATION_ERROR') {
    return Object.values(error.fields)[0] ?? MESSAGES.VALIDATION_ERROR;
  }
  if (SERVER_KNOWS_BETTER.includes(error.code) && error.serverMessage) {
    return error.serverMessage;
  }
  return MESSAGES[error.code];
}
