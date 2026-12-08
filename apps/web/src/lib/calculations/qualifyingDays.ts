/**
 * Qualifying-day logic (pure, no side effects).
 *
 * A qualifying day requires at least QUALIFYING_MINUTES (360) study
 * minutes within one local calendar day (Requirements 8.1, 8.2).
 */

import { QUALIFYING_MINUTES } from '@studyquest/shared';

/**
 * Returns true iff the given minutes total meets the qualifying threshold.
 *
 * Property 1: isQualifyingDay(m) iff m >= 360; monotone non-decreasing in m.
 * Requirement 8.1.
 */
export function isQualifyingDay(minutes: number): boolean {
  return minutes >= QUALIFYING_MINUTES;
}

/**
 * Returns the set of day keys from `dailyTotalsMap` that qualify.
 *
 * Requirements 8.1, 8.2.
 */
export function qualifyingDaysFromHistory(
  dailyTotalsMap: Map<string, number>,
): Set<string> {
  const result = new Set<string>();
  for (const [day, minutes] of dailyTotalsMap) {
    if (isQualifyingDay(minutes)) result.add(day);
  }
  return result;
}
