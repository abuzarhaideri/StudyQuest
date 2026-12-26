/** Month calendar and year grid of study days (pure). Weeks start on Monday. */
import { QUALIFYING_MINUTES, addDays, isQualifyingDay } from '@studyquest/shared';
import { daySeries, isoWeekStart, type DayMinutes } from './analytics';

/** 0 = no study, 3 = goal reached, 1 and 2 = less and more than half of it. */
export type StudyLevel = 0 | 1 | 2 | 3;

export function studyLevel(minutes: number): StudyLevel {
  if (isQualifyingDay(minutes)) return 3;
  if (minutes >= QUALIFYING_MINUTES / 2) return 2;
  return minutes > 0 ? 1 : 0;
}

export interface MonthCalendar {
  /** Empty cells before the 1st. */
  leading: number;
  days: DayMinutes[];
}

export function monthCalendar(
  totals: readonly DayMinutes[],
  today: string,
): MonthCalendar {
  const first = `${today.slice(0, 8)}01`;
  const nextMonth = addDays(first, 31).slice(0, 8);
  const last = addDays(`${nextMonth}01`, -1);
  return {
    leading: Math.round(
      (Date.parse(first) - Date.parse(isoWeekStart(first))) / 86_400_000,
    ),
    days: daySeries(totals, first, last),
  };
}

export interface YearGrid {
  /** Columns of seven days, oldest first; days after today are left out of the last. */
  weeks: DayMinutes[][];
  /** Column at which a month starts. */
  months: { column: number; day: string }[];
  goalDays: number;
  studiedMinutes: number;
}

const WEEKS = 53;

/** The 53 weeks that end with the current one. */
export function yearGrid(totals: readonly DayMinutes[], today: string): YearGrid {
  const from = addDays(isoWeekStart(today), -7 * (WEEKS - 1));
  const days = daySeries(totals, from, today);
  const weeks = Array.from({ length: WEEKS }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const months: YearGrid['months'] = [];
  weeks.forEach((week, column) => {
    const first = week.find(({ day }) => day.endsWith('-01'));
    // The label needs room for three letters before the edge.
    if (first && column < WEEKS - 1) months.push({ column, day: first.day });
  });
  return {
    weeks,
    months,
    goalDays: days.filter(({ minutes }) => isQualifyingDay(minutes)).length,
    studiedMinutes: days.reduce((sum, { minutes }) => sum + minutes, 0),
  };
}
