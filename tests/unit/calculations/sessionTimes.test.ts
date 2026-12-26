/**
 * Session form date/time interpretation (Requirements 3.2, 3.3, 3.11).
 */

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { localDayOf } from '@studyquest/shared';
import {
  formatDuration,
  resolveSessionTimes,
  sessionLabel,
  timeInputValue,
  wallTimeToUtcMs,
} from '../../../apps/web/src/features/study/sessionTimes';

const utc = (iso: string) => Date.parse(iso);

describe('wallTimeToUtcMs', () => {
  it('inverts the displayed wall-clock time in any timezone (within an hour repeat)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          'UTC',
          'Asia/Karachi',
          'America/New_York',
          'Europe/Berlin',
          'Australia/Lord_Howe',
          'Pacific/Kiritimati',
        ),
        fc.integer({
          min: utc('2023-01-01T00:00:00Z'),
          max: utc('2026-01-01T00:00:00Z'),
        }),
        (tz, ms) => {
          const minute = Math.floor(ms / 60_000) * 60_000;
          const day = localDayOf(minute, tz);
          const time = timeInputValue(minute, tz);
          const back = wallTimeToUtcMs(day, time, tz);
          expect(back).not.toBeNull();
          // The same wall time, and the first occurrence if it repeats.
          expect(localDayOf(back!, tz)).toBe(day);
          expect(timeInputValue(back!, tz)).toBe(time);
          expect(minute - back!).toBeGreaterThanOrEqual(0);
          expect(minute - back!).toBeLessThanOrEqual(3_600_000);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('returns null for a time skipped by daylight saving', () => {
    expect(wallTimeToUtcMs('2024-03-10', '02:30', 'America/New_York')).toBeNull();
    expect(wallTimeToUtcMs('2024-03-10', '03:30', 'America/New_York')).toBe(
      utc('2024-03-10T07:30:00Z'),
    );
  });
});

describe('resolveSessionTimes', () => {
  it('reads an end before the start as the next day', () => {
    expect(resolveSessionTimes('2024-06-30', '23:30', '00:45', 'UTC')).toEqual({
      times: {
        startMs: utc('2024-06-30T23:30:00Z'),
        durationMin: 75,
        endsNextDay: '2024-07-01',
      },
    });
  });

  it('reports a year that is still being typed instead of failing', () => {
    for (const date of ['', '0002-12-20', '0020-12-20', '0202-12-20', '1999-12-31']) {
      for (const tz of ['UTC', 'America/New_York', 'Asia/Karachi']) {
        expect(resolveSessionTimes(date, '09:00', '10:00', tz)).toEqual({
          errors: { date: 'Enter a valid date.' },
        });
      }
    }
    expect(resolveSessionTimes('2000-01-01', '09:00', '10:00', 'UTC')).toHaveProperty(
      'times',
    );
  });

  it('keeps a same-day session on its day', () => {
    expect(resolveSessionTimes('2024-06-30', '08:00', '09:00', 'Asia/Karachi')).toEqual({
      times: {
        startMs: utc('2024-06-30T03:00:00Z'),
        durationMin: 60,
        endsNextDay: null,
      },
    });
  });

  it('measures real elapsed time across a clock change', () => {
    const result = resolveSessionTimes(
      '2024-03-10',
      '01:00',
      '04:00',
      'America/New_York',
    );
    expect(result).toMatchObject({ times: { durationMin: 120 } });
  });

  it('rejects zero duration, missing and skipped values on the right field', () => {
    const fields = (...args: [string, string, string]) => {
      const result = resolveSessionTimes(...args, 'America/New_York');
      return 'errors' in result ? Object.keys(result.errors) : [];
    };
    expect(fields('2024-06-30', '08:00', '08:00')).toEqual(['endTime']);
    expect(fields('', '08:00', '09:00')).toEqual(['date']);
    expect(fields('2024-06-30', '', '')).toEqual(['startTime', 'endTime']);
    expect(fields('2024-03-10', '02:30', '04:00')).toEqual(['startTime']);
    expect(fields('2024-03-10', '01:00', '02:30')).toEqual(['endTime']);
  });
});

describe('sessionLabel', () => {
  it('names a session by its start in its own timezone', () => {
    const label = sessionLabel({
      startedAtUtc: '2024-06-10T20:30:00.000Z',
      tz: 'Asia/Karachi',
    });
    expect(label).toMatch(/^Tue, Jun 11, 2024, 01:30/);
  });
});

describe('formatDuration', () => {
  it('never shows 60 minutes left over', () => {
    expect([30, 59.7, 60, 90, 119.8].map(formatDuration)).toEqual([
      '30 min',
      '1h',
      '1h',
      '1h 30m',
      '2h',
    ]);
  });
});
