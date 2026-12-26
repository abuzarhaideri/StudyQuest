import { describe, expect, it } from 'vitest';
import {
  computeAnalytics,
  daySeries,
  isoWeekStart,
  weekSeries,
} from '../../../apps/web/src/lib/calculations/analytics';
import type { Subject } from '../../../apps/web/src/lib/db/schema';
import { makeSession } from '../helpers/history';

const TODAY = '2024-06-20'; // a Thursday
const subject = (id: string, name: string): Subject => ({
  id,
  name,
  color: null,
  createdAt: '2024-01-01T00:00:00.000Z',
});

describe('series', () => {
  it('fills days without study with zero', () => {
    const totals = [
      { day: '2024-02-28', minutes: 10 },
      { day: '2024-03-01', minutes: 20 },
      { day: '2024-03-09', minutes: 99 },
    ];
    expect(daySeries(totals, '2024-02-28', '2024-03-02')).toEqual([
      { day: '2024-02-28', minutes: 10 },
      { day: '2024-02-29', minutes: 0 },
      { day: '2024-03-01', minutes: 20 },
      { day: '2024-03-02', minutes: 0 },
    ]);
  });

  it('weeks start on Monday, also across a year boundary', () => {
    expect(isoWeekStart('2024-06-17')).toBe('2024-06-17');
    expect(isoWeekStart('2024-06-23')).toBe('2024-06-17');
    expect(isoWeekStart('2025-01-01')).toBe('2024-12-30');
  });

  it('keeps weeks without study', () => {
    const days = daySeries(
      [
        { day: '2024-06-02', minutes: 10 },
        { day: '2024-06-03', minutes: 20 },
        { day: '2024-06-17', minutes: 40 },
      ],
      '2024-06-02',
      '2024-06-18',
    );
    expect(weekSeries(days)).toEqual([
      { weekStart: '2024-05-27', minutes: 10 },
      { weekStart: '2024-06-03', minutes: 20 },
      { weekStart: '2024-06-10', minutes: 0 },
      { weekStart: '2024-06-17', minutes: 40 },
    ]);
  });
});

describe('computeAnalytics', () => {
  it('is null without study time in the range (7.5)', () => {
    const old = makeSession({ startedAtUtc: '2024-01-01T10:00:00.000Z' });
    expect(computeAnalytics([], [], 'all', TODAY)).toBeNull();
    expect(computeAnalytics([old], [], '30d', TODAY)).toBeNull();
    expect(computeAnalytics([old], [], 'all', TODAY)).not.toBeNull();
  });

  it('includes the minutes after midnight of a session begun the evening before', () => {
    // The 7-day range starts on June 14.
    const evening = makeSession({
      startedAtUtc: '2024-06-13T23:00:00.000Z',
      durationMin: 100,
    });
    const data = computeAnalytics([evening], [], '7d', TODAY)!;
    expect(data.daily).toHaveLength(7);
    expect(data.daily[0]).toEqual({ day: '2024-06-14', minutes: 40 });
    expect(data.subjects.map(({ minutes }) => minutes)).toEqual([40]);
  });

  it('starts "all" on the first study day and covers a later local date', () => {
    const data = computeAnalytics(
      [
        makeSession({ startedAtUtc: '2024-06-18T10:00:00.000Z' }),
        makeSession({ startedAtUtc: '2024-06-20T20:00:00.000Z', tz: 'Asia/Tokyo' }),
      ],
      [],
      'all',
      TODAY,
    )!;
    expect(data.daily.map(({ minutes }) => minutes)).toEqual([60, 0, 0, 60]);
  });

  it('counts overlapping time once and for one subject only', () => {
    const data = computeAnalytics(
      [
        makeSession({ startedAtUtc: '2024-06-19T10:00:00.000Z', subjectId: 'm' }),
        makeSession({ startedAtUtc: '2024-06-19T10:30:00.000Z', subjectId: 'p' }),
      ],
      [subject('m', 'Maths'), subject('p', 'Physics')],
      '7d',
      TODAY,
    )!;
    expect(data.subjects).toEqual([
      { key: 'subject:m', name: 'Maths', detached: false, minutes: 60 },
      { key: 'subject:p', name: 'Physics', detached: false, minutes: 30 },
    ]);
  });

  it('keeps deleted subjects, live ones and unassigned time apart (4.10)', () => {
    const at = (hour: number, durationMin: number, more: object) =>
      makeSession({
        startedAtUtc: `2024-06-19T0${hour}:00:00.000Z`,
        durationMin,
        ...more,
      });
    const data = computeAnalytics(
      [
        at(1, 10, { subjectNameSnapshot: 'Art' }),
        at(2, 10, { subjectNameSnapshot: 'Art' }),
        at(3, 15, { subjectNameSnapshot: 'Biology' }),
        at(4, 12, { subjectId: 'art-2' }),
        at(5, 5, {}),
      ],
      [subject('art-2', 'Art')],
      '7d',
      TODAY,
    )!;
    expect(data.subjects.map((s) => [s.name, s.detached, s.minutes])).toEqual([
      ['Art', true, 20],
      ['Biology', true, 15],
      ['Art', false, 12],
      ['No subject', false, 5],
    ]);
    expect(new Set(data.subjects.map(({ key }) => key)).size).toBe(4);
  });

  it('uses the current name of a subject that was renamed', () => {
    const data = computeAnalytics(
      [
        makeSession({
          startedAtUtc: '2024-06-19T10:00:00.000Z',
          subjectId: 'm',
          subjectNameSnapshot: 'Old name',
        }),
      ],
      [subject('m', 'New name')],
      '7d',
      TODAY,
    )!;
    expect(data.subjects[0]).toMatchObject({ name: 'New name', detached: false });
  });

  it('flags days in the range with more than 24 recorded hours (3.7)', () => {
    const twice = (day: string) =>
      [1, 2].map(() =>
        makeSession({ startedAtUtc: `${day}T00:00:00.000Z`, durationMin: 721 }),
      );
    const data = computeAnalytics(
      [...twice('2024-06-19'), ...twice('2024-01-01')],
      [],
      '7d',
      TODAY,
    )!;
    expect(data.reviewDays.map((d) => [d.day, d.recordedMinutes, d.minutes])).toEqual([
      ['2024-06-19', 1442, 721],
    ]);
  });
});
