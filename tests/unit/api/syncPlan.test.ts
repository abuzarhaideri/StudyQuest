/** The daily budget of 20 submissions (Requirements 8.10, 15.4). */
import type { DailySummary } from '@studyquest/shared';
import { describe, expect, it } from 'vitest';
import type { SubmissionUsage } from '../../../apps/web/src/lib/api/submissionLog';
import { backoffDelay } from '../../../apps/web/src/lib/api/sync';
import { isCurrentDay, planNext } from '../../../apps/web/src/lib/api/syncPlan';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const NOW = Date.parse('2026-03-10T12:00:00Z');
const MIDNIGHT = Date.parse('2026-03-11T00:00:00Z');

const day = (date: string, tz = 'UTC'): DailySummary => ({ day: date, tz, minutes: 60 });
const TODAY = day('2026-03-10');
const YESTERDAY = day('2026-03-09');

function usage(part: Partial<SubmissionUsage> = {}): SubmissionUsage {
  return { older: 0, current: 0, lastCurrentAt: null, pausedUntil: 0, ...part };
}

describe('planNext', () => {
  it('has nothing to do for an empty queue', () => {
    expect(planNext([], usage(), NOW)).toEqual({ send: null, nextAt: null });
  });

  it('keeps the order of the queue', () => {
    expect(planNext([TODAY, YESTERDAY], usage(), NOW)).toEqual({ send: TODAY });
    expect(planNext([YESTERDAY], usage(), NOW)).toEqual({ send: YESTERDAY });
  });

  it('holds older days back after 12, but not the current one', () => {
    const spent = usage({ older: 12 });
    expect(planNext([YESTERDAY], usage({ older: 11 }), NOW)).toEqual({ send: YESTERDAY });
    expect(planNext([YESTERDAY], spent, NOW)).toEqual({ send: null, nextAt: MIDNIGHT });
    expect(planNext([TODAY, YESTERDAY], spent, NOW)).toEqual({ send: TODAY });
  });

  it('stops everything after 20', () => {
    const spent = usage({ older: 10, current: 10, lastCurrentAt: NOW - 5 * HOUR });
    expect(planNext([TODAY, YESTERDAY], spent, NOW)).toEqual({
      send: null,
      nextAt: MIDNIGHT,
    });
  });

  it('sends the current day at once while there is plenty left', () => {
    const recent = usage({ current: 11, lastCurrentAt: NOW - 1000 });
    expect(planNext([TODAY], recent, NOW)).toEqual({ send: TODAY });
  });

  it('spreads updates of the current day once the budget runs low', () => {
    const low = usage({ older: 12, current: 1, lastCurrentAt: NOW - MINUTE });
    expect(planNext([TODAY], low, NOW)).toEqual({
      send: null,
      nextAt: NOW + 29 * MINUTE,
    });
    expect(planNext([TODAY], low, NOW + 29 * MINUTE)).toEqual({ send: TODAY });
  });

  it('lets older days go first while the current day waits', () => {
    const low = usage({ older: 2, current: 12, lastCurrentAt: NOW - MINUTE });
    expect(planNext([TODAY, YESTERDAY], low, NOW)).toEqual({ send: YESTERDAY });
  });

  it('uses up what is left shortly before midnight', () => {
    const late = MIDNIGHT - 10 * MINUTE;
    const low = usage({ current: 15, lastCurrentAt: late - 3 * MINUTE });
    expect(planNext([TODAY], low, late)).toEqual({ send: TODAY });
  });

  it('judges each day in its own timezone', () => {
    // It is already March 11 in Auckland and still March 10 in New York.
    expect(isCurrentDay(day('2026-03-11', 'Pacific/Auckland'), NOW)).toBe(true);
    expect(isCurrentDay(day('2026-03-10', 'Pacific/Auckland'), NOW)).toBe(false);
    expect(isCurrentDay(day('2026-03-10', 'America/New_York'), NOW)).toBe(true);
  });

  it('waits for a day that has not begun', () => {
    const plan = planNext([day('2026-03-12')], usage(), NOW);
    expect(plan).toEqual({ send: null, nextAt: Date.parse('2026-03-12T00:00:00Z') });
  });
});

describe('backoffDelay', () => {
  it('doubles up to 15 minutes, with jitter over the upper half', () => {
    expect([1, 2, 3, 4].map((n) => backoffDelay(n, 1))).toEqual([
      5000, 10_000, 20_000, 40_000,
    ]);
    expect(backoffDelay(1, 0)).toBe(2500);
    expect(backoffDelay(50, 1)).toBe(15 * MINUTE);
  });
});
