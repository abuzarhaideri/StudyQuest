/**
 * Per-day study totals (pure). The one implementation behind the dashboard,
 * analytics, CSV export and sync queue (Requirements 3.3, 3.7, 3.10-3.12):
 *
 *  1. remove overlaps between sessions,
 *  2. split what is left at the local midnights of each session's own timezone,
 *  3. add up the fragments per local day.
 */
import {
  MAX_DAILY_MINUTES,
  dayEndUtcMs,
  localDayOf,
  nextDayKey,
  type DailySummary,
} from '@studyquest/shared';
import { splitOverlaps, type Interval } from './intervals';

const MINUTE_MS = 60_000;

/** The session fields that totals depend on. */
export interface SessionLike {
  startedAtUtc: string; // ISO-8601 UTC instant
  durationMin: number;
  tz: string; // IANA zone recorded at the session's start, immutable
}

/** A stretch of study that lies within one local day. */
export interface DayFragment<S extends SessionLike = SessionLike> extends Interval {
  day: string; // 'YYYY-MM-DD'
  session: S;
}

export interface DayTotal extends DailySummary {
  /** Time as recorded, overlaps included; can exceed `minutes` and the length of a day. */
  recordedMinutes: number;
}

type SessionInterval<S extends SessionLike> = Interval & { session: S };

function toInterval<S extends SessionLike>(session: S): SessionInterval<S> {
  const startMs = Date.parse(session.startedAtUtc);
  return {
    startMs,
    endMs: startMs + Math.round(session.durationMin * MINUTE_MS),
    session,
  };
}

/** Splits one interval at the local midnights of its session's timezone. */
function splitAtMidnights<S extends SessionLike>({
  startMs,
  endMs,
  session,
}: SessionInterval<S>): DayFragment<S>[] {
  const fragments: DayFragment<S>[] = [];
  const lastDay = localDayOf(endMs - 1, session.tz);
  let cursor = startMs;
  while (cursor < endMs) {
    let day = localDayOf(cursor, session.tz);
    let fragmentEnd = endMs;
    if (day !== lastDay) {
      // Zones that set clocks back across midnight repeat the end of a day that is
      // already over; that time belongs to the day after.
      if (dayEndUtcMs(day, session.tz) <= cursor) day = nextDayKey(day);
      fragmentEnd = Math.min(endMs, dayEndUtcMs(day, session.tz));
    }
    fragments.push({ day, session, startMs: cursor, endMs: fragmentEnd });
    cursor = fragmentEnd;
  }
  return fragments;
}

/** The local day a session ended on, whether or not other sessions overlap it. */
export function lastDayOf(session: SessionLike): string {
  return (
    splitAtMidnights(toInterval(session)).at(-1)?.day ??
    localDayOf(Date.parse(session.startedAtUtc), session.tz)
  );
}

/** All study time as non-overlapping single-day fragments, in chronological order. */
export function studyFragments<S extends SessionLike>(
  sessions: readonly S[],
): DayFragment<S>[] {
  return splitOverlaps(sessions.map(toInterval)).unique.flatMap(splitAtMidnights);
}

/**
 * One entry per local day with recorded study, ascending by day.
 *
 * `minutes` counts completed whole minutes, so that a day qualifies here exactly
 * when the submitted summary qualifies on the server. `tz` is that of the day's
 * first fragment.
 */
export function dailyTotals(sessions: readonly SessionLike[]): DayTotal[] {
  const days = new Map<string, { tz: string; studiedMs: number; recordedMs: number }>();
  const dayEntry = (fragment: DayFragment) => {
    let entry = days.get(fragment.day);
    if (!entry) {
      entry = { tz: fragment.session.tz, studiedMs: 0, recordedMs: 0 };
      days.set(fragment.day, entry);
    }
    return entry;
  };

  const { unique, duplicate } = splitOverlaps(sessions.map(toInterval));
  for (const fragment of unique.flatMap(splitAtMidnights)) {
    const entry = dayEntry(fragment);
    entry.studiedMs += fragment.endMs - fragment.startMs;
    entry.recordedMs += fragment.endMs - fragment.startMs;
  }
  for (const fragment of duplicate.flatMap(splitAtMidnights)) {
    dayEntry(fragment).recordedMs += fragment.endMs - fragment.startMs;
  }

  return [...days]
    .map(([day, { tz, studiedMs, recordedMs }]) => ({
      day,
      tz,
      minutes: Math.min(MAX_DAILY_MINUTES, Math.floor(studiedMs / MINUTE_MS)),
      recordedMinutes: Math.floor(recordedMs / MINUTE_MS),
    }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}

/**
 * Whole minutes per local day, of everything or of one subject. Time that sessions
 * share counts once, for the subject that had it first, like in the analytics.
 */
export function minutesPerDay(
  sessions: readonly (SessionLike & { subjectId: string | null })[],
  subjectId?: string,
): Map<string, number> {
  if (subjectId === undefined) {
    return new Map(dailyTotals(sessions).map(({ day, minutes }) => [day, minutes]));
  }
  const studiedMs = new Map<string, number>();
  for (const { day, session, startMs, endMs } of studyFragments(sessions)) {
    if (session.subjectId !== subjectId) continue;
    studiedMs.set(day, (studiedMs.get(day) ?? 0) + endMs - startMs);
  }
  return new Map([...studiedMs].map(([day, ms]) => [day, Math.floor(ms / MINUTE_MS)]));
}

/** True for days whose recorded time needs a second look (Requirement 3.7). */
export function needsReview(total: DayTotal): boolean {
  return total.recordedMinutes > MAX_DAILY_MINUTES;
}
