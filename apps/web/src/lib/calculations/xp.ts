/**
 * XP calculation helpers (pure, no side effects).
 *
 * Requirements: 8.2, 8.3.
 * Design §Business Logic: totalXpForHistory = 10 × qualifyingDays + sum(bonuses).
 */

import { XP_PER_QUALIFYING_DAY } from '@studyquest/shared';
import { isQualifyingDay } from './qualifyingDays';

/**
 * XP earned for a single day.
 *
 * Returns XP_PER_QUALIFYING_DAY (10) if the day qualifies, 0 otherwise.
 *
 * Property 2: xpForDay is 0 or XP_PER_QUALIFYING_DAY.
 * Requirement 8.2.
 */
export function xpForDay(minutes: number): number {
  return isQualifyingDay(minutes) ? XP_PER_QUALIFYING_DAY : 0;
}

/**
 * Total XP for a study history.
 *
 * total = sum of daily XP (10 per qualifying day) + streakBonuses.
 *
 * `streakBonuses` is provided externally (from `computeStreaks`) so that
 * this function remains a pure accumulator with no streak logic embedded.
 *
 * Property 2: totalXp = sum(xpForDay(d)) for all days + streakBonuses.
 * Requirements 8.2, 8.3.
 */
export function totalXpForHistory(
  dailyTotalsMap: Map<string, number>,
  streakBonuses: number,
): number {
  let dayXp = 0;
  for (const minutes of dailyTotalsMap.values()) {
    dayXp += xpForDay(minutes);
  }
  return dayXp + streakBonuses;
}
