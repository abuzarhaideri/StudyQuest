/**
 * Property 6: day attribution and midnight split. The oracle looks at every single
 * minute and asks a clock in the session's timezone which date it shows.
 */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { localDayOf } from '@studyquest/shared';
import {
  dailyTotals,
  studyFragments,
  type SessionLike,
} from '../../../apps/web/src/lib/calculations/dailyTotals';
import { localDate } from '../helpers/history';

const MINUTE = 60_000;
const zone = fc.constantFrom(
  'UTC',
  'America/New_York',
  'Europe/Berlin',
  'Asia/Kathmandu',
  'Asia/Beirut', // daylight saving starts at midnight: 00:00 does not exist
  'Australia/Lord_Howe',
  'Pacific/Honolulu',
);
// Two days before daylight saving changes in New York, Berlin, Beirut and Lord Howe.
const base = fc
  .constantFrom(
    '2024-03-08',
    '2024-03-29',
    '2024-04-05',
    '2024-10-04',
    '2024-10-25',
    '2024-11-01',
  )
  .map((day) => Date.parse(`${day}T00:00:00Z`));

const sessions = fc
  .tuple(
    base,
    fc.array(
      fc.record({
        offset: fc.integer({ min: 0, max: 4 * 1440 }),
        durationMin: fc.integer({ min: 1, max: 700 }),
        tz: zone,
      }),
      { maxLength: 6 },
    ),
  )
  .map(([start, list]) =>
    list.map(({ offset, durationMin, tz }): SessionLike => ({
      startedAtUtc: new Date(start + offset * MINUTE).toISOString(),
      durationMin,
      tz,
    })),
  );

/** Studied and recorded minutes per day, counted one minute at a time. */
function countMinutes(list: SessionLike[]) {
  const byStart = [...list].sort(
    (a, b) =>
      Date.parse(a.startedAtUtc) - Date.parse(b.startedAtUtc) ||
      b.durationMin - a.durationMin,
  );
  const seen = new Set<number>();
  const days = new Map<string, { minutes: number; recordedMinutes: number }>();
  for (const { startedAtUtc, durationMin, tz } of byStart) {
    for (let i = 0; i < durationMin; i++) {
      const minute = Date.parse(startedAtUtc) + i * MINUTE;
      const day = localDate(minute, tz);
      const entry = days.get(day) ?? { minutes: 0, recordedMinutes: 0 };
      entry.recordedMinutes++;
      if (!seen.has(minute)) entry.minutes++;
      seen.add(minute);
      days.set(day, entry);
    }
  }
  // A date can last longer than 24 hours when it is spent in several timezones.
  for (const entry of days.values()) entry.minutes = Math.min(1440, entry.minutes);
  return days;
}

describe('Property 6: day attribution and midnight split', () => {
  it('any instant belongs to the date a local clock shows', () => {
    fc.assert(
      fc.property(
        fc.date({
          min: new Date('2000-01-01'),
          max: new Date('2040-01-01'),
          noInvalidDate: true,
        }),
        zone,
        (instant, tz) => {
          expect(localDayOf(instant.getTime(), tz)).toBe(
            localDate(instant.getTime(), tz),
          );
        },
      ),
      { numRuns: 500 },
    );
  });

  it('daily totals equal counting minute by minute', () => {
    fc.assert(
      fc.property(sessions, (list) => {
        const totals = dailyTotals(list).map(({ day, minutes, recordedMinutes }) => [
          day,
          { minutes, recordedMinutes },
        ]);
        const expected = [...countMinutes(list)].sort(([a], [b]) => a.localeCompare(b));
        expect(totals).toEqual(expected);
      }),
      { numRuns: 200 },
    );
  });

  it('fragments cover the study time exactly once and never cross a midnight', () => {
    fc.assert(
      fc.property(sessions, (list) => {
        let previousEnd = -Infinity;
        for (const { startMs, endMs, day, session } of studyFragments(list)) {
          expect(startMs).toBeGreaterThanOrEqual(previousEnd);
          expect(endMs).toBeGreaterThan(startMs);
          expect(localDate(startMs, session.tz)).toBe(day);
          expect(localDate(endMs - 1, session.tz)).toBe(day);
          previousEnd = endMs;
        }
      }),
      { numRuns: 200 },
    );
  });

  it('a single session keeps its whole duration when it is split', () => {
    fc.assert(
      fc.property(
        base,
        fc.nat(4 * 1440),
        fc.integer({ min: 1, max: 3000 }),
        zone,
        (start, offset, durationMin, tz) => {
          const startedAtUtc = new Date(start + offset * MINUTE).toISOString();
          const fragments = studyFragments([{ startedAtUtc, durationMin, tz }]);
          const total = fragments.reduce((sum, f) => sum + f.endMs - f.startMs, 0);
          expect(total).toBe(durationMin * MINUTE);
          expect(new Set(fragments.map(({ day }) => day)).size).toBe(fragments.length);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('sessions recorded after a timezone change leave earlier days as they were', () => {
    fc.assert(
      fc.property(
        sessions,
        zone,
        fc.integer({ min: 1, max: 600 }),
        (before, tz, durationMin) => {
          const end = Math.max(
            Date.parse('2024-03-08T00:00:00Z'),
            ...before.map((s) => Date.parse(s.startedAtUtc) + s.durationMin * MINUTE),
          );
          const later = { startedAtUtc: new Date(end).toISOString(), durationMin, tz };
          const combined = new Map(
            dailyTotals([...before, later]).map((t) => [t.day, t]),
          );
          const added = new Map(dailyTotals([later]).map((t) => [t.day, t.minutes]));
          for (const { day, minutes, tz: recordedTz } of dailyTotals(before)) {
            // A day known only from overlapped time has no timezone of its own yet.
            expect(combined.get(day)).toMatchObject({
              tz: minutes > 0 ? recordedTz : expect.any(String),
              minutes: Math.min(1440, minutes + (added.get(day) ?? 0)),
            });
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
