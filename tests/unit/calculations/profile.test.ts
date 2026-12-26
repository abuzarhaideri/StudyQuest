import { describe, expect, it } from 'vitest';
import { computeProfile } from '../../../apps/web/src/lib/calculations/profile';
import { makeSession, shiftDay } from '../helpers/history';

const TODAY = '2024-06-20';
const NOON = Date.parse(`${TODAY}T12:00:00Z`);
const study = (day: string, durationMin: number, hour = '01') =>
  makeSession({ startedAtUtc: `${day}T${hour}:00:00.000Z`, durationMin });

describe('computeProfile', () => {
  it('is all zero before the first session', () => {
    expect(computeProfile([], TODAY, NOON)).toEqual({
      totalMinutes: 0,
      monthMinutes: 0,
      firstDay: null,
      daysStudied: 0,
      goalDays: 0,
      currentStreak: 0,
      longestStreak: 0,
      totalXp: 0,
    });
  });

  it('adds up everything since the first day, whatever the order', () => {
    const stats = computeProfile(
      [study(TODAY, 90), study('2022-02-01', 400), study('2024-05-31', 30)],
      TODAY,
      NOON,
    );
    expect(stats).toMatchObject({
      totalMinutes: 520,
      monthMinutes: 90,
      firstDay: '2022-02-01',
      daysStudied: 3,
      goalDays: 1,
    });
  });

  it('counts overlapping time once', () => {
    const stats = computeProfile(
      [study(TODAY, 60), study(TODAY, 120), study(TODAY, 30, '02')],
      TODAY,
      NOON,
    );
    expect(stats).toMatchObject({ totalMinutes: 120, daysStudied: 1 });
  });

  it('splits a night across two months', () => {
    const night = makeSession({
      startedAtUtc: '2024-05-31T23:00:00.000Z',
      durationMin: 120,
    });
    expect(computeProfile([night], TODAY, NOON)).toMatchObject({
      totalMinutes: 120,
      monthMinutes: 60,
      daysStudied: 2,
    });
  });

  it('has the same streak and XP rules as the dashboard', () => {
    const days = (start: string, count: number) =>
      Array.from({ length: count }, (_, i) => study(shiftDay(start, i), 360));
    expect(
      computeProfile([...days('2024-05-01', 7), ...days('2024-06-18', 2)], TODAY, NOON),
    ).toMatchObject({ currentStreak: 2, longestStreak: 7, totalXp: 140, goalDays: 9 });
  });
});
