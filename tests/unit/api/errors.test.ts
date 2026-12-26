/** Every failure becomes text the user can act on (Requirement 15.1). */
import { describe, expect, it } from 'vitest';
import {
  ApiError,
  apiErrorMessage,
  type CloudErrorCode,
} from '../../../apps/web/src/lib/api/errors';

describe('apiErrorMessage', () => {
  it.each<[CloudErrorCode, RegExp]>([
    ['NETWORK_ERROR', /check your connection and try again/i],
    ['NOT_CONFIGURED', /not available/i],
    ['UNAUTHENTICATED', /sign in again/i],
    ['INVALID_CREDENTIALS', /username and password do not match/i],
    ['USERNAME_TAKEN', /choose another/i],
    ['INVALID_JOIN_CODE', /check it with the group owner/i],
    ['SUBMISSION_LIMIT_EXCEEDED', /tomorrow/i],
    ['CSRF_INVALID', /allow cookies/i],
    ['SERVICE_UNAVAILABLE', /try again in a few minutes/i],
    ['INTERNAL_ERROR', /try again in a few minutes/i],
  ])('%s says what to do', (code, text) => {
    // The API's wording must not replace ours for these.
    expect(apiErrorMessage(new ApiError(code, { serverMessage: 'raw' }))).toMatch(text);
  });

  it('says how long to wait after too many requests', () => {
    const text = (retryAfterMs: number | null) =>
      apiErrorMessage(new ApiError('RATE_LIMITED', { retryAfterMs }));
    expect(text(1000)).toContain('Wait 1 second and');
    expect(text(30_000)).toContain('Wait 30 seconds and');
    expect(text(60_000)).toContain('Wait 1 minute and');
    expect(text(90_000)).toContain('Wait 2 minutes and');
    expect(text(null)).toContain('Wait 1 minute and');
  });

  it('prefers a field message for invalid input', () => {
    const fields = { username: 'You cannot send yourself a friend request.' };
    expect(apiErrorMessage(new ApiError('VALIDATION_ERROR', { fields }))).toBe(
      fields.username,
    );
    expect(apiErrorMessage(new ApiError('VALIDATION_ERROR'))).toMatch(/check it/i);
  });

  it.each<CloudErrorCode>(['CONFLICT', 'NOT_FOUND', 'FORBIDDEN'])(
    'uses the explanation of the API for %s and has its own as a fallback',
    (code) => {
      const serverMessage = 'You are already friends.';
      expect(apiErrorMessage(new ApiError(code, { serverMessage }))).toBe(serverMessage);
      expect(apiErrorMessage(new ApiError(code))).toMatch(/^[A-Z].{20,}\.$/);
    },
  );

  it('never shows the text of an unexpected exception', () => {
    expect(apiErrorMessage(new Error('x is undefined'))).toMatch(/something went wrong/i);
  });
});
