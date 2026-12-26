import { describe, expect, it } from 'vitest';
import { buildDayLine } from '../../../apps/web/src/lib/calculations/dayLine';
import { makeSession } from '../helpers/history';

const TODAY = '2024-06-20';
const at = (time: string, day = TODAY) => Date.parse(`${day}T${time}:00.000Z`);
const study = (time: string, durationMin: number, day = TODAY) =>
  makeSession({ startedAtUtc: new Date(at(time, day)).toISOString(), durationMin });
const line = (sessions: ReturnType<typeof study>[], now = '15:00') =>
  buildDayLine(sessions, [], TODAY, 'UTC', at(now));

describe('buildDayLine', () => {
  it('runs from 6 to midnight with a label every three hours', () => {
    const { ticks, nowLeft, blocks } = line([]);
    expect(ticks.map(({ atMs }) => new Date(atMs).getUTCHours())).toEqual([
      6, 9, 12, 15, 18, 21, 0,
    ]);
    expect(ticks[ticks.length - 1]?.left).toBe(100);
    expect(nowLeft).toBe(50);
    expect(blocks).toEqual([]);
  });

  it('places sessions by their time', () => {
    const { blocks, subjects } = line([study('06:00', 90), study('15:00', 180)]);
    expect(blocks.map(({ left, width }) => [left, width])).toEqual([
      [0, expect.closeTo(8.333, 2)],
      [50, expect.closeTo(16.667, 2)],
    ]);
    expect(subjects).toMatchObject([{ name: 'No subject', minutes: 270 }]);
  });

  it('starts earlier after a session before 6, still on a three-hour step', () => {
    const { blocks, ticks } = line([study('04:15', 60)]);
    expect(new Date(ticks[0]?.atMs ?? 0).getUTCHours()).toBe(3);
    expect(blocks[0]?.left).toBeCloseTo((1.25 / 21) * 100);
  });

  it('shows only the part of a night that belongs to today', () => {
    const { blocks, ticks } = line([study('23:00', 120, '2024-06-19')]);
    expect(new Date(ticks[0]?.atMs ?? 0).getUTCHours()).toBe(0);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ left: 0, width: expect.closeTo(4.167, 2) });
  });

  it('keeps early mornings and the last label apart on the edges', () => {
    expect(line([], '03:00').nowLeft).toBe(0);
    for (const [day, hours] of [
      ['2024-03-10', 23],
      ['2024-11-03', 25],
    ] as const) {
      const tz = 'America/New_York';
      const { ticks } = buildDayLine([], [], day, tz, 0);
      const lefts = ticks.map(({ left }) => left);
      const smallest = Math.min(
        ...lefts.slice(1).map((left, i) => left - (lefts[i] ?? 0)),
      );
      expect((smallest / 100) * (hours - 6), day).toBeGreaterThanOrEqual(1.5);
      expect(lefts[lefts.length - 1]).toBe(100);
    }
  });
});
