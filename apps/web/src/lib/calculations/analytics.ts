/** Personal analytics (pure): zero-filled day/week series and minutes per subject (7.1, 7.2). */
import { addDays, type DailySummary } from '@studyquest/shared';
import type { StudySession, Subject } from '../db/schema';
import {
  dailyTotals,
  needsReview,
  studyFragments,
  type DayFragment,
  type DayTotal,
} from './dailyTotals';

export type DateRangeOption = '7d' | '30d' | '90d' | 'all';

const RANGE_DAYS: Record<Exclude<DateRangeOption, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

export interface DayMinutes {
  day: string;
  minutes: number;
}

export interface WeekMinutes {
  /** The Monday the ISO week starts on. */
  weekStart: string;
  minutes: number;
}

export interface SubjectMinutes {
  key: string;
  name: string;
  /** The subject was deleted; `name` is what it was called then (4.10). */
  detached: boolean;
  minutes: number;
}

export interface AnalyticsData {
  daily: DayMinutes[];
  weekly: WeekMinutes[];
  subjects: SubjectMinutes[];
  /** Days with more than 24 hours recorded (3.7). */
  reviewDays: DayTotal[];
}

/** One entry for every calendar day from `from` to `to`, days without study as zero. */
export function daySeries(
  totals: readonly Pick<DailySummary, 'day' | 'minutes'>[],
  from: string,
  to: string,
): DayMinutes[] {
  const minutesByDay = new Map(totals.map(({ day, minutes }) => [day, minutes]));
  const series: DayMinutes[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    series.push({ day, minutes: minutesByDay.get(day) ?? 0 });
  }
  return series;
}

export function isoWeekStart(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** Weekly sums of a gapless day series; weeks without study therefore stay in as zero. */
export function weekSeries(days: readonly DayMinutes[]): WeekMinutes[] {
  const weeks: WeekMinutes[] = [];
  for (const { day, minutes } of days) {
    const weekStart = isoWeekStart(day);
    const current = weeks[weeks.length - 1];
    if (current?.weekStart === weekStart) current.minutes += minutes;
    else weeks.push({ weekStart, minutes });
  }
  return weeks;
}

type SubjectRef = Pick<StudySession, 'subjectId' | 'subjectNameSnapshot'>;

function subjectOf(
  session: SubjectRef,
  subjectNames: ReadonlyMap<string, string>,
): Omit<SubjectMinutes, 'minutes'> {
  const liveName = session.subjectId && subjectNames.get(session.subjectId);
  if (session.subjectId && liveName) {
    return { key: `subject:${session.subjectId}`, name: liveName, detached: false };
  }
  if (session.subjectNameSnapshot) {
    const name = session.subjectNameSnapshot;
    return { key: `deleted:${name}`, name, detached: true };
  }
  return { key: 'none', name: 'No subject', detached: false };
}

/**
 * Study minutes per subject, largest first. Time shared by overlapping sessions
 * counts once, for the session that started first, so subjects add up to the total.
 */
export function minutesBySubject(
  fragments: readonly DayFragment<StudySession>[],
  subjects: readonly Subject[],
): SubjectMinutes[] {
  const subjectNames = new Map(subjects.map(({ id, name }) => [id, name]));
  const byKey = new Map<string, { entry: SubjectMinutes; ms: number }>();
  for (const { session, startMs, endMs } of fragments) {
    const subject = subjectOf(session, subjectNames);
    const group = byKey.get(subject.key) ?? { entry: { ...subject, minutes: 0 }, ms: 0 };
    group.ms += endMs - startMs;
    byKey.set(subject.key, group);
  }
  return [...byKey.values()]
    .map(({ entry, ms }) => ({ ...entry, minutes: Math.round(ms / 60_000) }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

/**
 * Analytics for a date range ending today, or null when nothing was studied in it
 * (7.5). Takes the full history: the range filter applies to fragments, because a
 * session from the evening before the range can reach into it.
 */
export function computeAnalytics(
  sessions: readonly StudySession[],
  subjects: readonly Subject[],
  range: DateRangeOption,
  today: string,
): AnalyticsData | null {
  const allTotals = dailyTotals(sessions);
  const firstDay = allTotals[0]?.day;
  const lastDay = allTotals[allTotals.length - 1]?.day;
  if (firstDay === undefined || lastDay === undefined) return null;

  const from = range === 'all' ? firstDay : addDays(today, 1 - RANGE_DAYS[range]);
  // After travelling west, the latest study day can lie ahead of the local date.
  const to = range === 'all' && lastDay > today ? lastDay : today;
  const inRange = ({ day }: { day: string }) => day >= from && day <= to;

  const totals = allTotals.filter(inRange);
  if (totals.length === 0) return null;

  const daily = daySeries(totals, from, to);
  return {
    daily,
    weekly: weekSeries(daily),
    subjects: minutesBySubject(studyFragments(sessions).filter(inRange), subjects),
    reviewDays: totals.filter(needsReview),
  };
}
