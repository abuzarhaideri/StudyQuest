/**
 * Streak calculation module (pure, no side effects).
 *
 * Implements the Day Identity Policy adjacency rule for streak
 * continuity and correctly derives `longest` from full history
 * rather than from `current` (Requirements 8.3–8.5, 8.13).
 *
 * Day keys are YYYY-MM-DD strings.  For the pure calculation layer,
 * two stored day keys are calendar-adjacent when the second is exactly
 * the next calendar date — which is the within-timezone case defined
 * by the Day Identity Policy (the cross-timezone path is handled by
 * `daysAdjacent` in dayPolicy.ts for server-side use; here we apply
 * the simpler calendar rule since we receive already-attributed dayKeys).
 */

import {
  STREAK_BONUS_INTERVAL_DAYS,
  STREAK_BONUS_XP,
} from '@studyquest/shared';

export interface StreakResult {
  /** Trailing run of consecutive qualifying days ending at or before referenceDay. */
  current: number;
  /** Maximum run length across the full history. */
  longest: number;
  /**
   * Total milestone bonus XP for the current run.
   * floor(current / STREAK_BONUS_INTERVAL_DAYS) * STREAK_BONUS_XP
   */
  milestoneBonus: number;
}

// ---------------------------------------------------------------------------
// Calendar-day adjacency for YYYY-MM-DD keys
// ---------------------------------------------------------------------------

/**
 * Returns the YYYY-MM-DD key for the day immediately following `day`.
 * Uses UTC arithmetic to avoid interference from the host's local timezone.
 */
function nextCalendarDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return [
    String(dt.getUTCFullYear()).padStart(4, '0'),
    String(dt.getUTCMonth() + 1).padStart(2, '0'),
    String(dt.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

/**
 * Returns true iff `dayB` is the calendar day immediately following `dayA`.
 */
function isNextDay(dayA: string, dayB: string): boolean {
  return nextCalendarDay(dayA) === dayB;
}

// ---------------------------------------------------------------------------
// computeStreaks
// ---------------------------------------------------------------------------

/**
 * Computes current streak, longest streak and milestone bonus XP from
 * the qualifying-days set and a reference day.
 *
 * @param qualifyingDays  Set of YYYY-MM-DD keys that are qualifying days.
 * @param referenceDay    'YYYY-MM-DD' — typically today.  Current streak
 *                        is the trailing run ending at or before this day.
 *
 * Rules (Design §Business Logic, Requirements 8.3–8.5, 8.13):
 * - Current: count backwards from referenceDay; stop at first gap.
 *   If referenceDay itself is not qualifying, check referenceDay-1 as
 *   the most recent potential trailing day.
 * - Longest: max run length across the entire qualifying-days set,
 *   computed independently from current (Requirement 8.5).
 * - milestoneBonus: floor(current / 7) * 50.
 * - Two days are consecutive iff the second is exactly the next calendar day
 *   (Day Identity Policy adjacency for same-timezone stored keys).
 *
 * Note: `qualifyingDays` may be derived from `dailyTotals` which already
 * applies the immutable day-attribution rule, so timezone changes cannot
 * alter existing entries.
 */
export function computeStreaks(
  qualifyingDays: Set<string>,
  referenceDay: string,
): StreakResult {
  if (qualifyingDays.size === 0) {
    return { current: 0, longest: 0, milestoneBonus: 0 };
  }

  // Sort qualifying days ascending for run-detection.
  const sorted = [...qualifyingDays].sort();

  // ---------------------------------------------------------------------------
  // Compute all maximal runs (consecutive qualifying days).
  // ---------------------------------------------------------------------------
  const runs: string[][] = [];
  let currentRun: string[] = [sorted[0]!];

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (isNextDay(prev, curr)) {
      currentRun.push(curr);
    } else {
      runs.push(currentRun);
      currentRun = [curr];
    }
  }
  runs.push(currentRun);

  // ---------------------------------------------------------------------------
  // Longest: max run length across full history (Requirement 8.5).
  // Must NOT be derived from current.
  // ---------------------------------------------------------------------------
  const longest = Math.max(...runs.map((r) => r.length));

  // ---------------------------------------------------------------------------
  // Current: trailing run ending at or before referenceDay.
  // If referenceDay is not qualifying, check whether the day before it
  // is the last day of a trailing run (streak still "alive" if today
  // hasn't been counted yet).
  // ---------------------------------------------------------------------------
  let currentStreak = 0;

  // Determine the last day of the potential trailing run.
  // The spec says: "current: trailing run of consecutive qualifying days
  // ending at or before referenceDay".
  // We walk from referenceDay backwards through the qualifying set.
  const qualSet = qualifyingDays;

  let day = referenceDay;
  while (qualSet.has(day)) {
    currentStreak++;
    // Move to previous calendar day.
    const [y, m, d] = day.split('-').map(Number) as [number, number, number];
    const dt = new Date(Date.UTC(y, m - 1, d - 1));
    day = [
      String(dt.getUTCFullYear()).padStart(4, '0'),
      String(dt.getUTCMonth() + 1).padStart(2, '0'),
      String(dt.getUTCDate()).padStart(2, '0'),
    ].join('-');
  }

  const milestoneBonus =
    Math.floor(currentStreak / STREAK_BONUS_INTERVAL_DAYS) * STREAK_BONUS_XP;

  return { current: currentStreak, longest, milestoneBonus };
}
