/**
 * Conversions between stored UTC instants and the wall-clock date and times
 * shown in the session form and list (pure). Sessions are always shown in the
 * timezone they were recorded in, matching their immutable day key (3.11).
 */

import { addDays, localDayOf } from '@studyquest/shared';
import { formatDay, formatTime } from '../../lib/calculations/format';
import { EARLIEST_DAY } from '../../lib/db/dayKey';
import type { StudySession } from '../../lib/db/schema';

const MINUTE_MS = 60_000;

const wallFormatters = new Map<string, Intl.DateTimeFormat>();

function wallFormatter(tz: string): Intl.DateTimeFormat {
  let formatter = wallFormatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    wallFormatters.set(tz, formatter);
  }
  return formatter;
}

/** 'HH:MM' wall-clock time of an instant in `tz`, as used by time inputs. */
export function timeInputValue(utcMs: number, tz: string): string {
  return wallFormatter(tz).format(new Date(utcMs));
}

/**
 * The instant at which clocks in `tz` show `day` and `time`, or null when they
 * never do (skipped by a daylight-saving change). A time that occurs twice
 * resolves to its first occurrence.
 */
export function wallTimeToUtcMs(day: string, time: string, tz: string): number | null {
  const asUtc = Date.parse(`${day}T${time}:00.000Z`);
  if (Number.isNaN(asUtc)) return null;
  const matches: number[] = [];
  // The offset is constant except around a change, so the offsets in force a
  // day before and a day after cover both sides of it.
  for (const probe of [asUtc - 24 * 60 * MINUTE_MS, asUtc + 24 * 60 * MINUTE_MS]) {
    const probeWall = Date.parse(
      `${localDayOf(probe, tz)}T${timeInputValue(probe, tz)}:00.000Z`,
    );
    const candidate = asUtc - (probeWall - probe);
    if (localDayOf(candidate, tz) === day && timeInputValue(candidate, tz) === time) {
      matches.push(candidate);
    }
  }
  return matches.length === 0 ? null : Math.min(...matches);
}

export interface SessionTimes {
  startMs: number;
  durationMin: number;
  /** Local date the session ends on when that is the day after it started. */
  endsNextDay: string | null;
}

export type SessionTimesError = Partial<Record<'date' | 'startTime' | 'endTime', string>>;

const SKIPPED = 'The clocks changed on this date, so this time does not exist.';

/**
 * Interprets the form's date, start and end. An end earlier than the start
 * means the session ran past midnight and ended the next day.
 */
export function resolveSessionTimes(
  date: string,
  startTime: string,
  endTime: string,
  tz: string,
): { times: SessionTimes } | { errors: SessionTimesError } {
  const errors: SessionTimesError = {};
  // While a year is typed, the field already reports dates such as 0002-12-20.
  if (date < EARLIEST_DAY || Number.isNaN(Date.parse(`${date}T00:00:00.000Z`))) {
    errors.date = 'Enter a valid date.';
  }
  if (!startTime) errors.startTime = 'Start time is required.';
  if (!endTime) errors.endTime = 'End time is required.';
  if (Object.keys(errors).length > 0) return { errors };
  if (startTime === endTime) {
    return { errors: { endTime: 'End time must be different from start time.' } };
  }

  const endsNextDay = endTime < startTime ? addDays(date, 1) : null;
  const startMs = wallTimeToUtcMs(date, startTime, tz);
  const endMs = wallTimeToUtcMs(endsNextDay ?? date, endTime, tz);
  if (startMs === null) return { errors: { startTime: SKIPPED } };
  if (endMs === null) return { errors: { endTime: SKIPPED } };
  return { times: { startMs, durationMin: (endMs - startMs) / MINUTE_MS, endsNextDay } };
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const rest = total % 60;
  return rest > 0 ? `${Math.floor(total / 60)}h ${rest}m` : `${total / 60}h`;
}

/** Names a session by its start, for example 'Mon, Jan 15, 2024, 10:00 AM'. */
export function sessionLabel({
  startedAtUtc,
  tz,
}: Pick<StudySession, 'startedAtUtc' | 'tz'>): string {
  const startMs = Date.parse(startedAtUtc);
  return `${formatDay(localDayOf(startMs, tz))}, ${formatTime(startMs, tz)}`;
}
