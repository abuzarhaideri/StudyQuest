/** 'h'/'m' text for whole minutes, e.g. 45 -> '45m', 360 -> '6h', 95 -> '1h 35m'. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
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
