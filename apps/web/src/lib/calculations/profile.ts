/** The user's own record across everything stored on this device (pure). */
import { computeProgress, currentStreakAt, isQualifyingDay } from '@studyquest/shared';
import { dailyTotals, type SessionLike } from './dailyTotals';

export interface ProfileStats {
  /** All study time ever recorded, overlapping time counted once. */
  totalMinutes: number;
  /** Study time in the calendar month of `today`. */
  monthMinutes: number;
  /** First local day with study time; null before the first session. */
  firstDay: string | null;
  daysStudied: number;
  goalDays: number;
  currentStreak: number;
  longestStreak: number;
  totalXp: number;
}

export function computeProfile(
  sessions: readonly SessionLike[],
  today: string,
  nowMs: number,
): ProfileStats {
  const totals = dailyTotals(sessions);
  const { latestRun, longestStreak, totalXp } = computeProgress(totals);
  const sum = (days: typeof totals) =>
    days.reduce((all, { minutes }) => all + minutes, 0);
  const month = today.slice(0, 7);
  return {
    totalMinutes: sum(totals),
    monthMinutes: sum(totals.filter(({ day }) => day.startsWith(month))),
    firstDay: totals[0]?.day ?? null,
    daysStudied: totals.filter(({ minutes }) => minutes > 0).length,
    goalDays: totals.filter(({ minutes }) => isQualifyingDay(minutes)).length,
    currentStreak: currentStreakAt(latestRun, nowMs),
    longestStreak,
    totalXp,
  };
}
