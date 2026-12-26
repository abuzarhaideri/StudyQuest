/**
 * Local-day key derivation (Day Identity Policy, design §Business Logic).
 *
 * A session's `dayLocal` is derived ONCE from the UTC start instant and
 * the IANA timezone active at start, then stored immutably (3.3, 3.11,
 * 3.12). Timezone changes never rewrite existing keys.
 */

import { isValidTimezone, localDayOf as localDayOfMs } from '@studyquest/shared';
import { RepositoryError } from './errors';

export class TimezoneValidationError extends RepositoryError {
  constructor(tz: string) {
    super(`Unknown or invalid IANA timezone identifier: "${tz}"`, 'VALIDATION');
    this.name = 'TimezoneValidationError';
  }
}

/** Throws TimezoneValidationError if `tz` is not a supported IANA zone. */
export function assertValidTimezone(tz: string): void {
  if (!isValidTimezone(tz)) throw new TimezoneValidationError(tz);
}

/**
 * 'YYYY-MM-DD' of the local calendar day containing `instant` in `tz`.
 */
export function localDayOf(startedAtUtc: string, tz: string): string {
  assertValidTimezone(tz);
  const instant = new Date(startedAtUtc);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid ISO-8601 UTC timestamp: "${startedAtUtc}"`);
  }
  return localDayOfMs(instant.getTime(), tz);
}

/**
 * The runtime's current IANA timezone. Browsers that cannot map the system
 * setting report nothing or a non-IANA value; UTC then keeps the app usable.
 */
export function runtimeTimezone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isValidTimezone(tz) ? tz : 'UTC';
}

/** 'YYYY-MM-DD' for "now" in the given (or runtime) timezone. */
export function todayLocal(tz?: string | null): string {
  const zone = tz ?? runtimeTimezone();
  return localDayOf(new Date().toISOString(), zone);
}

/** True iff `day` is a real calendar date in strict 'YYYY-MM-DD' form. */
export function isValidDayKey(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Older days are typing mistakes, and a chart from there to today would be endless. */
export const EARLIEST_DAY = '2000-01-01';
