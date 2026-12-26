/**
 * Properties 1-5 (design, Correctness Properties), checked against brute-force
 * oracles that share no code with the implementation.
 */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  computeProgress,
  currentStreakAt,
  isQualifyingDay,
  type DailySummary,
} from '@studyquest/shared';
import { dailyTotals } from '../../../apps/web/src/lib/calculations/dailyTotals';
import { localDate, makeSession, shiftDay } from '../helpers/history';

const RUNS = { numRuns: 200 };
const ZONES = [
  'UTC',
  'America/New_York',
  'Europe/London',
  'Asia/Kolkata',
  'Australia/Lord_Howe', // half-hour daylight saving
  'Pacific/Kiritimati', // UTC+14
  'Pacific/Honolulu',
];

const QUARTER = 15 * 60_000;
const dayStarts = new Map<string, number>();
/** First quarter hour at which a clock in `tz` shows `day`, found by looking at each. */
function firstInstant(day: string, tz: string): number {
  const key = `${tz} ${day}`;
  let instant = dayStarts.get(key);
  if (instant === undefined) {
    instant = Date.parse(`${day}T00:00:00Z`) - 15 * 3_600_000;
    while (localDate(instant, tz) < day) instant += QUARTER;
    dayStarts.set(key, instant);
  }
  return instant;
}

function follows(a: DailySummary, b: DailySummary): boolean {
  return (
    b.day === shiftDay(a.day, 1) &&
    firstInstant(b.day, b.tz) <= firstInstant(shiftDay(a.day, 1), a.tz)
  );
}

/** All maximal runs: every [from, to] window that is unbroken and cannot be extended. */
function maximalRuns(days: DailySummary[]): DailySummary[][] {
  const good = days
    .filter(({ minutes }) => minutes >= 360)
    .sort((a, b) => a.day.localeCompare(b.day));
  const unbroken = (from: number, to: number) =>
    good.slice(from + 1, to + 1).every((day, i) => follows(good[from + i]!, day));
  const runs: DailySummary[][] = [];
  for (let from = 0; from < good.length; from++) {
    for (let to = from; to < good.length; to++) {
      const extendable =
        (from > 0 && unbroken(from - 1, to)) ||
        (to < good.length - 1 && unbroken(from, to + 1));
      if (unbroken(from, to) && !extendable) runs.push(good.slice(from, to + 1));
    }
  }
  return runs;
}

const minutes = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: 360, max: 1440 }) },
  { weight: 1, arbitrary: fc.integer({ min: 0, max: 359 }) },
  { weight: 1, arbitrary: fc.constantFrom(359, 360) },
);
// Around the daylight saving changes of 2024 on both hemispheres.
const startDay = fc.constantFrom('2024-02-20', '2024-03-25', '2024-09-25', '2024-10-20');

/** Up to 40 days in a row whose timezone changes now and then. */
const travelHistory = fc
  .tuple(
    startDay,
    fc.array(fc.record({ minutes, zone: fc.nat(ZONES.length - 1), travels: fc.nat(6) }), {
      maxLength: 40,
    }),
  )
  .map(([start, entries]) => {
    let tz = ZONES[0]!;
    return entries.map((entry, i): DailySummary => {
      if (i === 0 || entry.travels === 0) tz = ZONES[entry.zone]!;
      return { day: shiftDay(start, i), tz, minutes: entry.minutes };
    });
  });

describe('Property 1: qualifying threshold', () => {
  it('qualifies exactly from 360 minutes on, and more minutes never hurt', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1440 }), (m) => {
        expect(isQualifyingDay(m)).toBe(!(m < 360));
        expect(isQualifyingDay(m + 1) || !isQualifyingDay(m)).toBe(true);
      }),
      RUNS,
    );
  });
});

describe('Property 2: daily XP additivity', () => {
  it('gives 10 XP per qualifying day', () => {
    fc.assert(
      fc.property(travelHistory, (history) => {
        const { awards } = computeProgress(history);
        const daily = awards.filter(({ kind }) => kind === 'qualifying_day');
        expect(daily.map(({ day }) => day)).toEqual(
          history.filter((d) => d.minutes >= 360).map(({ day }) => day),
        );
        expect(daily.every(({ xp }) => xp === 10)).toBe(true);
      }),
      RUNS,
    );
  });

  it('adding a session never takes the qualifying status from a day', () => {
    const sessions = fc.array(
      fc
        .tuple(fc.integer({ min: 0, max: 3 * 1440 }), fc.integer({ min: 1, max: 600 }))
        .map(([offset, durationMin]) =>
          makeSession({
            startedAtUtc: new Date(
              Date.parse('2024-03-09T05:00:00Z') + offset * 60_000,
            ).toISOString(),
            durationMin,
            tz: 'America/New_York',
          }),
        ),
      { minLength: 1, maxLength: 8 },
    );
    fc.assert(
      fc.property(sessions, ([added, ...before]) => {
        const qualifying = (list: Parameters<typeof dailyTotals>[0]) =>
          dailyTotals(list)
            .filter((total) => isQualifyingDay(total.minutes))
            .map(({ day }) => day);
        expect(qualifying([...before, added!])).toEqual(
          expect.arrayContaining(qualifying(before)),
        );
      }),
      RUNS,
    );
  });
});

describe('Property 3: streak bonus recurrence', () => {
  it('pays floor(N / 7) * 50 for every run, on its 7th, 14th, ... day', () => {
    fc.assert(
      fc.property(travelHistory, (history) => {
        const { awards, totalXp } = computeProgress(history);
        const expected = maximalRuns(history).flatMap((run) =>
          run.filter((_, i) => i % 7 === 6).map(({ day }) => day),
        );
        const bonuses = awards.filter(({ kind }) => kind === 'streak_bonus');
        expect(bonuses.map(({ day }) => day)).toEqual(expected);
        expect(totalXp).toBe(
          maximalRuns(history).reduce(
            (sum, { length }) => sum + length * 10 + Math.floor(length / 7) * 50,
            0,
          ),
        );
      }),
      RUNS,
    );
  });
});

describe('Property 4: run splitting', () => {
  it('current is the run ending today, or yesterday while today can still qualify', () => {
    fc.assert(
      fc.property(
        startDay,
        fc.constantFrom(...ZONES),
        fc.array(minutes, { minLength: 1, maxLength: 30 }),
        fc.integer({ min: 0, max: 2 }),
        fc.double({ min: 0, max: 0.999, noNaN: true }),
        (start, tz, list, idleDays, timeOfDay) => {
          const history = list.map((m, i) => ({
            day: shiftDay(start, i),
            tz,
            minutes: m,
          }));
          const today = shiftDay(start, list.length - 1 + idleDays);
          const dayStart = firstInstant(today, tz);
          const dayLength = firstInstant(shiftDay(today, 1), tz) - dayStart;
          const now = dayStart + Math.floor(dayLength * timeOfDay);

          const good = new Set(history.filter((d) => d.minutes >= 360).map((d) => d.day));
          let day = good.has(today) ? today : shiftDay(today, -1);
          let expected = 0;
          for (; good.has(day); day = shiftDay(day, -1)) expected++;

          expect(currentStreakAt(computeProgress(history).latestRun, now)).toBe(expected);
        },
      ),
      RUNS,
    );
  });

  it('a missed day splits a run into two independent ones', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        fc.option(fc.integer({ min: 0, max: 359 })),
        (before, after, missedMinutes) => {
          const history = Array.from({ length: before + 1 + after }, (_, i) => ({
            day: shiftDay('2024-03-01', i),
            tz: 'America/New_York',
            minutes: i === before ? (missedMinutes ?? 0) : 400,
          })).filter((_, i) => i !== before || missedMinutes !== null);
          expect(computeProgress(history)).toMatchObject({
            longestStreak: Math.max(before, after),
            latestRun: { length: after },
          });
        },
      ),
      RUNS,
    );
  });
});

describe('Property 5: longest streak', () => {
  it('matches the enumeration of all runs and is never below the latest one', () => {
    fc.assert(
      fc.property(travelHistory, (history) => {
        const runs = maximalRuns(history);
        const { longestStreak, latestRun } = computeProgress(history);
        expect(longestStreak).toBe(Math.max(0, ...runs.map(({ length }) => length)));
        expect(latestRun?.length ?? 0).toBe(runs[runs.length - 1]?.length ?? 0);
        expect(longestStreak).toBeGreaterThanOrEqual(latestRun?.length ?? 0);
      }),
      RUNS,
    );
  });

  it('does not depend on the order of the days', () => {
    fc.assert(
      fc.property(
        travelHistory.chain((history) =>
          fc.tuple(
            fc.constant(history),
            fc.shuffledSubarray(history, { minLength: history.length }),
          ),
        ),
        ([history, shuffled]) => {
          expect(computeProgress(shuffled)).toEqual(computeProgress(history));
        },
      ),
      RUNS,
    );
  });
});
