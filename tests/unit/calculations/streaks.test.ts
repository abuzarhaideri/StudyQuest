/**
 * Qualifying days, XP, streaks and day adjacency. The rules live in the shared
 * package because the API applies them too (Requirements 8.1-8.5, 8.13).
 */
import { describe, expect, it } from 'vitest';
import {
  computeProgress,
  currentStreakAt,
  daysAdjacent,
  isQualifyingDay,
  type DailySummary,
} from '@studyquest/shared';
import { shiftDay } from '../helpers/history';

const at = (iso: string) => Date.parse(iso);

function run(start: string, length: number, tz = 'UTC'): DailySummary[] {
  return Array.from({ length }, (_, i) => ({
    day: shiftDay(start, i),
    tz,
    minutes: 360,
  }));
}

describe('isQualifyingDay', () => {
  it('needs 360 minutes', () => {
    expect([0, 359, 360, 1440].map(isQualifyingDay)).toEqual([false, false, true, true]);
  });
});

describe('computeProgress', () => {
  it('is empty without qualifying days', () => {
    expect(computeProgress([{ day: '2024-01-01', tz: 'UTC', minutes: 359 }])).toEqual({
      awards: [],
      totalXp: 0,
      longestStreak: 0,
      latestRun: null,
    });
  });

  it.each([
    [6, 60],
    [7, 70 + 50],
    [13, 130 + 50],
    [14, 140 + 100],
    [21, 210 + 150],
  ])('awards %i days in a row %i XP', (length, xp) => {
    expect(computeProgress(run('2024-01-01', length)).totalXp).toBe(xp);
  });

  it('keeps the bonus of a streak after it broke', () => {
    const before = run('2024-01-01', 7);
    const after = run('2024-01-10', 1);
    expect(computeProgress(before).totalXp).toBe(120);
    expect(computeProgress([...before, ...after]).totalXp).toBe(130);
  });

  it('takes the longest streak from the whole history, in any input order', () => {
    const history = [...run('2024-01-13', 3), ...run('2024-01-01', 10)];
    const { longestStreak, latestRun } = computeProgress(history);
    expect(longestStreak).toBe(10);
    expect(latestRun).toEqual({ length: 3, lastDay: '2024-01-15', lastTz: 'UTC' });
  });

  it('a day below the goal separates two streaks', () => {
    const [first, , last] = run('2024-01-01', 3);
    const short = { day: '2024-01-02', tz: 'UTC', minutes: 359 };
    expect(computeProgress([first!, short, last!]).longestStreak).toBe(1);
  });
});

describe('currentStreakAt', () => {
  const { latestRun } = computeProgress(run('2024-01-10', 5)); // Jan 10-14

  it('counts the run ending today', () => {
    expect(currentStreakAt(latestRun, at('2024-01-14T20:00:00Z'))).toBe(5);
  });

  it('still counts the run ending yesterday while today has not qualified yet (8.4)', () => {
    expect(currentStreakAt(latestRun, at('2024-01-15T00:00:00Z'))).toBe(5);
    expect(currentStreakAt(latestRun, at('2024-01-15T23:59:59.999Z'))).toBe(5);
  });

  it('is zero once a whole day was missed (8.4)', () => {
    expect(currentStreakAt(latestRun, at('2024-01-16T00:00:00Z'))).toBe(0);
  });

  it('is zero without any qualifying day', () => {
    expect(currentStreakAt(null, at('2024-01-15T00:00:00Z'))).toBe(0);
  });
});

describe('daysAdjacent', () => {
  it('holds for the next calendar day only', () => {
    expect(daysAdjacent('2024-01-15', 'UTC', '2024-01-16', 'UTC')).toBe(true);
    expect(daysAdjacent('2024-01-15', 'UTC', '2024-01-17', 'UTC')).toBe(false);
  });

  it('a day is not adjacent to itself', () => {
    expect(daysAdjacent('2024-01-15', 'UTC', '2024-01-15', 'UTC')).toBe(false);
  });

  it('holds across daylight saving changes', () => {
    const tz = 'America/New_York';
    expect(daysAdjacent('2024-03-10', tz, '2024-03-11', tz)).toBe(true);
    expect(daysAdjacent('2024-11-03', tz, '2024-11-04', tz)).toBe(true);
  });

  it('compares UTC intervals after a timezone change (8.13)', () => {
    // Tokyo's Jan 16 begins while it is still Jan 15 in UTC.
    expect(daysAdjacent('2024-01-15', 'UTC', '2024-01-16', 'Asia/Tokyo')).toBe(true);
    // Honolulu's Jan 16 begins 10 hours after Jan 15 ended in UTC.
    expect(daysAdjacent('2024-01-15', 'UTC', '2024-01-16', 'Pacific/Honolulu')).toBe(
      false,
    );
  });

  it('a gap opened by travelling west breaks the streak (8.13)', () => {
    const history = [
      ...run('2024-01-10', 3),
      ...run('2024-01-13', 2, 'Pacific/Honolulu'),
    ];
    expect(computeProgress(history)).toMatchObject({
      longestStreak: 3,
      latestRun: { length: 2 },
    });
  });
});
