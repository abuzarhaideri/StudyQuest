/**
 * Day Identity Policy helpers (pure, no side effects).
 *
 * Single source of truth for local-day derivation, UTC-interval
 * construction and day-adjacency checking used by streak logic and
 * daily-total calculations (Design §Day Identity Policy;
 * Requirements 3.3, 3.11, 3.12, 8.13).
 *
 * Re-exports localDayOf from lib/db/dayKey for use in pure calculation
 * modules that cannot import from db (keeping the pure layer clean).
 */

// ---------------------------------------------------------------------------
// Helpers for formatting local dates using Intl (no date-fns-tz needed)
// ---------------------------------------------------------------------------

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function getDayFormatter(tz: string): Intl.DateTimeFormat {
  let fmt = dayFormatters.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dayFormatters.set(tz, fmt);
  }
  return fmt;
}

// ---------------------------------------------------------------------------
// localDayOf — duplicated here so pure calculation files have no db import
// ---------------------------------------------------------------------------

/**
 * Returns 'YYYY-MM-DD' for the local calendar day of `utcMs` in `tz`.
 *
 * This is the canonical derivation used at session-creation time
 * (Day Identity Policy §1; Requirement 3.3).  The same value is stored
 * immutably on the session so it is never recomputed after a timezone
 * change (3.11, 3.12).
 */
export function localDayOf(utcMs: number, tz: string): string {
  const instant = new Date(utcMs);
  return getDayFormatter(tz).format(instant);
}

// ---------------------------------------------------------------------------
// UTC-interval bounds for a local calendar day
// ---------------------------------------------------------------------------

/**
 * Returns the UTC ms timestamp of the START (inclusive) of local calendar
 * day `day` (YYYY-MM-DD) in timezone `tz`.
 *
 * That is, midnight at the beginning of the day in that timezone.
 */
export function dayStartUtcMs(day: string, tz: string): number {
  // Parse the date components and find the UTC instant that equals
  // midnight in the given timezone.  We use Intl.DateTimeFormat in
  // reverse via binary-search would be complex, so instead we use
  // the standard Date constructor with a timezone string annotation.
  //
  // The simplest reliable approach: construct the ISO string
  // "YYYY-MM-DDT00:00:00" and parse it in the given timezone by
  // using the Intl API to verify and adjust.  However, the cleanest
  // cross-platform method is to use Date.parse with the numeric offset,
  // but we don't have that directly.
  //
  // We use the temporal-polyfill-free trick:
  // Build a Date from "YYYY-MM-DDT00:00:00" treated as UTC, then
  // determine the offset for that timezone at that moment, and correct.
  // This is accurate as long as we iterate once for DST transitions.
  const [year, month, dayNum] = day.split('-').map(Number) as [number, number, number];

  // Initial guess: midnight UTC of that date.
  let guessMs = Date.UTC(year, month - 1, dayNum, 0, 0, 0, 0);

  // Determine what local day our guess maps to in the target tz.
  // If it's already the right day, we may need to subtract the offset.
  // We iterate up to twice to handle DST boundary cases.
  for (let attempt = 0; attempt < 3; attempt++) {
    const guessLocalDay = localDayOf(guessMs, tz);
    if (guessLocalDay === day) {
      // Walk backwards to find the actual start of this day.
      // Binary search over the 25-hour window before guessMs.
      let lo = guessMs - 26 * 3600_000;
      let hi = guessMs;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (localDayOf(mid, tz) === day) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      return hi;
    } else if (guessLocalDay < day) {
      // Guess is before target day; advance.
      guessMs += 3600_000;
    } else {
      // Guess is after target day; retreat.
      guessMs -= 3600_000;
    }
  }

  // Final fallback: use the binary-search approach directly.
  let lo = Date.UTC(year, month - 1, dayNum - 1, 0, 0, 0, 0);
  let hi = Date.UTC(year, month - 1, dayNum + 1, 0, 0, 0, 0);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (localDayOf(mid, tz) === day) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return hi;
}

/**
 * Returns the UTC ms timestamp of the END (exclusive) of local calendar
 * day `day` in timezone `tz`.  Equivalent to the start of the next day.
 */
export function dayEndUtcMs(day: string, tz: string): number {
  return dayStartUtcMs(nextDayKey(day), tz);
}

// ---------------------------------------------------------------------------
// Day-key arithmetic
// ---------------------------------------------------------------------------

/**
 * Advance a YYYY-MM-DD key by one calendar day.
 * Uses UTC arithmetic to avoid any local-timezone interference.
 */
export function nextDayKey(day: string): string {
  const [year, month, dayNum] = day.split('-').map(Number) as [number, number, number];
  const d = new Date(Date.UTC(year, month - 1, dayNum + 1));
  return [
    String(d.getUTCFullYear()).padStart(4, '0'),
    String(d.getUTCMonth() + 1).padStart(2, '0'),
    String(d.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

/**
 * Returns true when day B immediately follows day A in calendar order
 * (regardless of timezone), using the Day Identity Policy adjacency rule:
 *
 *   startUtc(B, tzB) <= endUtc(A, tzA)
 *
 * i.e., the UTC interval of B starts at or before the UTC interval of A ends.
 * Within one timezone this is exactly "B is the next calendar date".
 * Across a timezone change it correctly handles DST and tz shifts.
 *
 * Requirements: 8.4, 8.13; Design §Day Identity Policy §3.
 */
export function daysAdjacent(
  dayA: string,
  tzA: string,
  dayB: string,
  tzB: string,
): boolean {
  const endOfA = dayEndUtcMs(dayA, tzA);
  const startOfB = dayStartUtcMs(dayB, tzB);
  return startOfB <= endOfA;
}
