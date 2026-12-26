import { describe, expect, it } from 'vitest';
import {
  dailyTotals,
  minutesPerDay,
  needsReview,
  studyFragments,
  type SessionLike,
} from '../../../apps/web/src/lib/calculations/dailyTotals';

const session = (startedAtUtc: string, durationMin: number, tz = 'UTC'): SessionLike => ({
  startedAtUtc,
  durationMin,
  tz,
});

const minutesByDay = (sessions: SessionLike[]) =>
  Object.fromEntries(dailyTotals(sessions).map(({ day, minutes }) => [day, minutes]));

describe('studyFragments', () => {
  it('keeps a session within one day whole', () => {
    const only = session('2024-01-15T10:00:00.000Z', 60);
    expect(studyFragments([only])).toEqual([
      {
        day: '2024-01-15',
        session: only,
        startMs: Date.parse('2024-01-15T10:00:00.000Z'),
        endMs: Date.parse('2024-01-15T11:00:00.000Z'),
      },
    ]);
  });

  it('ignores sessions without duration', () => {
    expect(studyFragments([session('2024-01-15T10:00:00.000Z', 0)])).toEqual([]);
  });

  it('does not touch the next day when a session ends exactly at midnight', () => {
    const days = studyFragments([session('2024-01-15T23:00:00.000Z', 60)]);
    expect(days.map(({ day }) => day)).toEqual(['2024-01-15']);
  });
});

describe('dailyTotals', () => {
  it('returns nothing without sessions', () => {
    expect(dailyTotals([])).toEqual([]);
  });

  it('adds up separate sessions and counts overlapping time once (3.10)', () => {
    expect(
      minutesByDay([
        session('2024-01-15T08:00:00.000Z', 60),
        session('2024-01-15T10:00:00.000Z', 120),
        session('2024-01-15T11:00:00.000Z', 90),
      ]),
    ).toEqual({ '2024-01-15': 60 + 150 });
  });

  it("splits at midnight in the session's timezone, not in UTC (3.3)", () => {
    // 23:30 to 01:00 in New York.
    expect(
      minutesByDay([session('2024-01-16T04:30:00.000Z', 90, 'America/New_York')]),
    ).toEqual({ '2024-01-15': 30, '2024-01-16': 60 });
  });

  it('keeps the timezone of each session when two zones touch or overlap (3.11)', () => {
    // 23:30-24:00 in New York, then straight on with a clock set to Tokyo (14:00).
    const newYork = session('2024-01-16T04:30:00.000Z', 30, 'America/New_York');
    const tokyo = session('2024-01-16T05:00:00.000Z', 60, 'Asia/Tokyo');
    expect(dailyTotals([newYork, tokyo])).toEqual([
      { day: '2024-01-15', tz: 'America/New_York', minutes: 30, recordedMinutes: 30 },
      { day: '2024-01-16', tz: 'Asia/Tokyo', minutes: 60, recordedMinutes: 60 },
    ]);
  });

  it("records the timezone of the day's first fragment, whatever the input order", () => {
    const early = session('2024-01-15T08:00:00.000Z', 60, 'Europe/Berlin');
    const late = session('2024-01-15T18:00:00.000Z', 60, 'Europe/London');
    expect(dailyTotals([late, early])[0]).toMatchObject({
      tz: 'Europe/Berlin',
      minutes: 120,
    });
  });

  it('counts whole minutes only, so 359.5 minutes do not qualify', () => {
    expect(minutesByDay([session('2024-01-15T00:00:00.000Z', 359.5)])).toEqual({
      '2024-01-15': 359,
    });
  });

  it('does not lose a minute to the seconds of individual sessions', () => {
    // Two sessions of 30.5 minutes: 61 whole minutes together.
    expect(
      minutesByDay([
        session('2024-01-15T08:00:10.000Z', 30.5),
        session('2024-01-15T09:00:50.000Z', 30.5),
      ]),
    ).toEqual({ '2024-01-15': 61 });
  });

  it('handles 23 and 25 hour days', () => {
    const allDay = (day: string, hours: number) =>
      dailyTotals([session(`${day}T05:00:00.000Z`, hours * 60, 'America/New_York')]);
    // Clocks go forward on Mar 10, 2024: the day is over after 23 hours.
    expect(allDay('2024-03-10', 24).map(({ day, minutes }) => [day, minutes])).toEqual([
      ['2024-03-10', 23 * 60],
      ['2024-03-11', 60],
    ]);
    // Clocks go back on Nov 3, 2024: 25 hours fit, the total stays capped at 24.
    const longDay = dailyTotals([
      session('2024-11-03T04:00:00.000Z', 25 * 60, 'America/New_York'),
    ]);
    expect(longDay).toEqual([
      {
        day: '2024-11-03',
        tz: 'America/New_York',
        minutes: 1440,
        recordedMinutes: 1500,
      },
    ]);
  });

  it('terminates where clocks go back across midnight', () => {
    // St. John's, Nov 2, 2008: 00:01 went back to 23:01 the day before.
    const totals = dailyTotals([
      session('2008-11-02T01:00:00.000Z', 300, 'America/St_Johns'),
    ]);
    expect(totals.map(({ day }) => day)).toEqual(['2008-11-01', '2008-11-02']);
    expect(totals.reduce((sum, { minutes }) => sum + minutes, 0)).toBe(300);
  });
});

describe('needsReview (3.7)', () => {
  const fifteenHours = [
    session('2024-01-15T00:00:00.000Z', 900),
    session('2024-01-15T00:00:00.000Z', 900),
  ];

  it('looks at recorded time before overlaps are removed', () => {
    const [total] = dailyTotals(fifteenHours);
    expect(total).toMatchObject({ minutes: 900, recordedMinutes: 1800 });
    expect(needsReview(total!)).toBe(true);
  });

  it('accepts a completely filled day', () => {
    expect(
      dailyTotals([session('2024-01-15T00:00:00.000Z', 1440)]).map(needsReview),
    ).toEqual([false]);
  });

  it('splits a long session over its days before judging them', () => {
    expect(
      dailyTotals([session('2024-01-15T12:00:00.000Z', 1500)]).map(needsReview),
    ).toEqual([false, false]);
  });
});

describe('minutesPerDay', () => {
  const of = (subjectId: string | null, startedAtUtc: string, durationMin: number) => ({
    ...session(startedAtUtc, durationMin),
    subjectId,
  });
  const sessions = [
    of('bio', '2024-01-15T10:00:00.000Z', 300),
    of('chem', '2024-01-15T14:30:00.000Z', 60),
    of(null, '2024-01-15T23:00:00.000Z', 120),
  ];

  it('gives the totals of the days, split at midnight', () => {
    expect([...minutesPerDay(sessions)]).toEqual([
      ['2024-01-15', 390],
      ['2024-01-16', 60],
    ]);
  });

  it('counts time shared by two subjects only for the first', () => {
    expect([...minutesPerDay(sessions, 'bio')]).toEqual([['2024-01-15', 300]]);
    expect([...minutesPerDay(sessions, 'chem')]).toEqual([['2024-01-15', 30]]);
  });
});
