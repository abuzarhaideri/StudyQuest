/**
 * Day Identity Policy helpers (pure; shared by the web app and the API).
 *
 * A local calendar day `d` recorded with timezone `Z` maps to the UTC interval
 * [startUtc(d, Z), endUtc(d, Z)), which is 23, 24 or 25 hours long under DST.
 * Day attribution, adjacency and streaks are all decided on these intervals
 * (Requirements 3.3, 3.11, 3.12, 8.13).
 */

const HOUR_MS = 3_600_000;

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

function getDayFormatter(tz: string): Intl.DateTimeFormat {
  let formatter = dayFormatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    dayFormatters.set(tz, formatter);
  }
  return formatter;
}

/** True iff the runtime knows `tz` as a named IANA zone (not a raw UTC offset). */
export function isValidTimezone(tz: string): boolean {
  if (!/^[A-Za-z]/.test(tz)) return false;
  try {
    getDayFormatter(tz);
    return true;
  } catch {
    return false;
  }
}

/** 'YYYY-MM-DD' of the local calendar day containing the instant `utcMs` in `tz`. */
export function localDayOf(utcMs: number, tz: string): string {
  return getDayFormatter(tz).format(new Date(utcMs));
}

/** Shift a 'YYYY-MM-DD' key by whole calendar days (UTC arithmetic, host-tz independent). */
export function addDays(day: string, amount: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + amount)).toISOString().slice(0, 10);
}

export function nextDayKey(day: string): string {
  return addDays(day, 1);
}

const dayStarts = new Map<string, number>();
const DAY_START_CACHE_LIMIT = 20_000;

/**
 * UTC ms of the first instant (inclusive) of local day `day` in `tz`.
 *
 * Local days never start more than 14h before or 12h after UTC midnight of the
 * same date, so the boundary is binary-searched inside that window. Results are
 * cached: histories hit the same few hundred boundaries over and over.
 */
export function dayStartUtcMs(day: string, tz: string): number {
  const key = `${tz}|${day}`;
  const cached = dayStarts.get(key);
  if (cached !== undefined) return cached;

  const utcMidnight = Date.parse(`${day}T00:00:00.000Z`);
  let before = utcMidnight - 15 * HOUR_MS;
  let atOrAfter = utcMidnight + 13 * HOUR_MS;
  while (atOrAfter - before > 1) {
    const middle = Math.floor((before + atOrAfter) / 2);
    if (localDayOf(middle, tz) >= day) atOrAfter = middle;
    else before = middle;
  }

  if (dayStarts.size >= DAY_START_CACHE_LIMIT) dayStarts.clear();
  dayStarts.set(key, atOrAfter);
  return atOrAfter;
}

/** UTC ms of the end (exclusive) of local day `day` in `tz`. */
export function dayEndUtcMs(day: string, tz: string): number {
  return dayStartUtcMs(nextDayKey(day), tz);
}

/**
 * True when day B directly continues day A: B is the next calendar date and, across a
 * timezone change, no UTC gap opened between the two days (Requirements 8.4, 8.13).
 *
 * The date check matters only for zones 24 h or more apart, where dates two apart can
 * touch. Without it, lowering the day between them could join two runs and raise XP.
 */
export function daysAdjacent(
  dayA: string,
  tzA: string,
  dayB: string,
  tzB: string,
): boolean {
  if (nextDayKey(dayA) !== dayB) return false;
  return tzA === tzB || dayStartUtcMs(dayB, tzB) <= dayEndUtcMs(dayA, tzA);
}
