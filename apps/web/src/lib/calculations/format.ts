import { addDays } from '@studyquest/shared';

/** 'h'/'m' text for whole minutes, e.g. 45 -> '45m', 360 -> '6h', 95 -> '1h 35m'. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** For narrow columns: '45m', '6h', '6.2h'. Rounded down, so 5h 59m never looks like 6h. */
export function formatMinutesShort(minutes: number): string {
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 6) / 10}h`;
}

/** '1 day', '6 days'. */
export function formatDays(count: number): string {
  return count === 1 ? '1 day' : `${count} days`;
}

/** Dates and times are English like the rest of the app, whatever the browser prefers. */
const LOCALE = 'en-US';

const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

/**
 * Formats a 'YYYY-MM-DD' key without shifting it into the viewer's timezone,
 * by default as 'Mon, Jan 15, 2024'.
 */
export function formatDay(
  day: string,
  options: Intl.DateTimeFormatOptions = FULL_DATE,
): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(LOCALE, {
    ...options,
    timeZone: 'UTC',
  });
}

/** 'today', 'in 1 day', 'in 12 days', for a day that is not over. */
export function countdown(day: string, today: string): string {
  const days = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  return days <= 0 ? 'today' : `in ${formatDays(days)}`;
}

/** 'Today', 'Yesterday' or a short date, with the year only when it is another one. */
export function formatRecentDay(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  return formatDay(day, {
    month: 'short',
    day: 'numeric',
    ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
  });
}

const timeFormatters = new Map<string, Intl.DateTimeFormat>();

function timeFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    // The 12 or 24 hour clock is the user's own; only the language is fixed.
    const { hourCycle } = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
    }).resolvedOptions();
    formatter = new Intl.DateTimeFormat(LOCALE, {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle,
    });
    timeFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock time of an instant in `timeZone`, e.g. '09:05 AM' or '09:05'. */
export function formatTime(utcMs: number, timeZone: string): string {
  return timeFormatter(timeZone).format(utcMs);
}

/** A round hour for an axis: '6 AM', or '06:00' where clocks have 24 hours. */
export function formatHour(utcMs: number, timeZone: string): string {
  const text = formatTime(utcMs, timeZone);
  return text.replace(/^0?(\d+):00 (AM|PM)$/, '$1 $2');
}
