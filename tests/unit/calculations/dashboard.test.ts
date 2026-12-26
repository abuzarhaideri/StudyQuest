import { describe, expect, it } from 'vitest';
import { computeDashboard } from '../../../apps/web/src/lib/calculations/dashboard';
import { computeProfile } from '../../../apps/web/src/lib/calculations/profile';
import { makeSession, shiftDay } from '../helpers/history';

const TODAY = '2024-06-20';
const NOON = Date.parse(`${TODAY}T12:00:00Z`);
const study = (day: string, durationMin: number) =>
  makeSession({ startedAtUtc: `${day}T01:00:00.000Z`, durationMin });

describe('computeDashboard (2.1, 2.2, 2.6)', () => {
  it('knows that nothing was recorded yet', () => {
    const stats = computeDashboard([], TODAY, NOON);
    expect(stats).toMatchObject({
      hasSessions: false,
      todayMinutes: 0,
      currentStreak: 0,
      totalXp: 0,
    });
    expect(stats.last7Days).toHaveLength(7);
  });

  it('keeps older history visible when the last week was empty', () => {
    const stats = computeDashboard([study('2024-01-10', 400)], TODAY, NOON);
    expect(stats).toMatchObject({ hasSessions: true, currentStreak: 0 });
    expect(stats.last7Days.every(({ minutes }) => minutes === 0)).toBe(true);
  });

  it('lists the last seven days oldest first, with empty days as zero', () => {
    const { last7Days } = computeDashboard(
      [study('2024-06-13', 30), study('2024-06-14', 45), study(TODAY, 90)],
      TODAY,
      NOON,
    );
    expect(last7Days.map(({ day }) => day)).toEqual(
      [-6, -5, -4, -3, -2, -1, 0].map((offset) => shiftDay(TODAY, offset)),
    );
    expect(last7Days.map(({ minutes }) => minutes)).toEqual([45, 0, 0, 0, 0, 0, 90]);
  });

  it('keeps the streak alive while today has not qualified', () => {
    const days = (start: string, count: number) =>
      Array.from({ length: count }, (_, i) => study(shiftDay(start, i), 360));
    const sessions = [
      ...days('2024-05-01', 7),
      ...days('2024-06-18', 2),
      study(TODAY, 30),
    ];
    const stats = computeDashboard(sessions, TODAY, NOON);
    expect(stats).toMatchObject({ currentStreak: 2, todayMinutes: 30 });
    // The XP of the earlier run stays.
    expect(stats.totalXp).toBe(computeProfile(sessions, TODAY, NOON).totalXp);
    expect(stats.totalXp).toBeGreaterThan(0);
  });

  it.each([
    [0, 0],
    [180, 50],
    [359, 99],
    [360, 100],
    [500, 100],
  ])('%i minutes are %i percent of the goal', (minutes, percent) => {
    const sessions = minutes > 0 ? [study(TODAY, minutes)] : [];
    expect(computeDashboard(sessions, TODAY, NOON).progressPct).toBe(percent);
  });

  it('handles three years of sessions well within the 300 ms budget (13.1)', () => {
    const start = Date.parse('2021-06-21T06:00:00Z');
    const sessions = Array.from({ length: 3285 }, (_, i) =>
      makeSession({
        id: String(i),
        startedAtUtc: new Date(start + i * 8 * 3_600_000).toISOString(),
        durationMin: 130,
        tz: 'America/New_York',
      }),
    );
    const before = performance.now();
    const stats = computeDashboard(sessions, TODAY, NOON);
    const elapsed = performance.now() - before;
    expect(stats.currentStreak).toBeGreaterThan(1000);
    expect(elapsed).toBeLessThan(300);
  });
});
