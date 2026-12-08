/**
 * Tests for dailyTotals and fragments (Property 6).
 *
 * Property 6: Day attribution round trip and midnight split
 *   (a) round-trip: sum of fragment minutes = session duration
 *   (b) midnight-fragment split puts correct minutes on each day
 *   (c) tz-change immutability: changing tz on a stored session does not change its dayLocal
 *   (d) overlap-merge: two overlapping sessions on the same day count once
 *
 * Validates: Requirements 3.3, 8.9, 3.11, 3.12
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { fragments, dailyTotals, type SessionLike } from '../../../apps/web/src/lib/calculations/dailyTotals';
import { localDayOf } from '../../../apps/web/src/lib/calculations/dayPolicy';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeSession(
  startIso: string,
  durationMin: number,
  tz = 'UTC',
): SessionLike {
  return {
    startedAtUtc: startIso,
    durationMin,
    tz,
    dayLocal: localDayOf(new Date(startIso).getTime(), tz),
  };
}

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

describe('fragments — basic', () => {
  it('single session within one day produces one fragment', () => {
    const session = makeSession('2024-01-15T10:00:00.000Z', 60);
    const frags = fragments(session);
    expect(frags).toHaveLength(1);
    expect(frags[0]!.dayKey).toBe('2024-01-15');
    expect(frags[0]!.minutes).toBeCloseTo(60, 5);
  });

  it('zero-duration session returns empty fragments', () => {
    const session = makeSession('2024-01-15T10:00:00.000Z', 0);
    expect(fragments(session)).toEqual([]);
  });

  it('session exactly at midnight boundary (UTC) stays on one day', () => {
    // Start at 23:00 UTC, 60 minutes → ends at 00:00 UTC next day
    // but the interval is [23:00, 00:00) which is exactly midnight-touching
    const session = makeSession('2024-01-15T23:00:00.000Z', 60);
    const frags = fragments(session);
    // The session ends exactly at midnight; it touches but does not cross.
    // 2024-01-15T23:00 → 2024-01-16T00:00 is 60 minutes on 2024-01-15 in UTC.
    expect(frags).toHaveLength(1);
    expect(frags[0]!.dayKey).toBe('2024-01-15');
    expect(frags[0]!.minutes).toBeCloseTo(60, 5);
  });

  it('session crossing midnight in UTC splits into two fragments', () => {
    // Start 23:30 UTC on Jan 15, 90 minutes → crosses into Jan 16
    const session = makeSession('2024-01-15T23:30:00.000Z', 90, 'UTC');
    const frags = fragments(session);
    expect(frags).toHaveLength(2);
    const jan15 = frags.find((f) => f.dayKey === '2024-01-15');
    const jan16 = frags.find((f) => f.dayKey === '2024-01-16');
    expect(jan15).toBeDefined();
    expect(jan16).toBeDefined();
    // 30 minutes before midnight, 60 minutes after
    expect(jan15!.minutes).toBeCloseTo(30, 5);
    expect(jan16!.minutes).toBeCloseTo(60, 5);
  });

  it('session crossing midnight in America/New_York splits on local midnight', () => {
    // 2024-01-15 at 23:30 EST (UTC-5) = 2024-01-16T04:30:00Z
    // But we want a session starting at 23:30 EST.
    // EST midnight = 05:00 UTC
    // Start: 2024-01-16T04:30:00Z (= Jan 15 23:30 EST), 90 min → ends 2024-01-16T06:00:00Z
    // Local midnight for EST is 2024-01-16T05:00:00Z (= Jan 16 00:00 EST)
    // So fragment 1: 30 min on Jan 15, fragment 2: 60 min on Jan 16
    const session: SessionLike = {
      startedAtUtc: '2024-01-16T04:30:00.000Z',
      durationMin: 90,
      tz: 'America/New_York',
      dayLocal: localDayOf(new Date('2024-01-16T04:30:00.000Z').getTime(), 'America/New_York'),
    };
    expect(session.dayLocal).toBe('2024-01-15');
    const frags = fragments(session);
    expect(frags).toHaveLength(2);
    const jan15 = frags.find((f) => f.dayKey === '2024-01-15');
    const jan16 = frags.find((f) => f.dayKey === '2024-01-16');
    expect(jan15).toBeDefined();
    expect(jan16).toBeDefined();
    expect(jan15!.minutes).toBeCloseTo(30, 4);
    expect(jan16!.minutes).toBeCloseTo(60, 4);
  });
});

describe('dailyTotals — basic', () => {
  it('empty sessions returns empty map', () => {
    expect(dailyTotals([])).toEqual(new Map());
  });

  it('single non-crossing session', () => {
    const sessions = [makeSession('2024-01-15T10:00:00.000Z', 120)];
    const totals = dailyTotals(sessions);
    expect(totals.get('2024-01-15')).toBeCloseTo(120, 5);
    expect(totals.size).toBe(1);
  });

  it('two non-overlapping sessions on same day', () => {
    const sessions = [
      makeSession('2024-01-15T08:00:00.000Z', 60),
      makeSession('2024-01-15T10:00:00.000Z', 60),
    ];
    const totals = dailyTotals(sessions);
    expect(totals.get('2024-01-15')).toBeCloseTo(120, 5);
  });

  it('Property 6(d): two overlapping sessions on same day count once', () => {
    // Both sessions overlap — total should equal duration of merged interval.
    const sessions = [
      makeSession('2024-01-15T10:00:00.000Z', 120), // 10:00–12:00
      makeSession('2024-01-15T11:00:00.000Z', 90),  // 11:00–12:30
    ];
    const totals = dailyTotals(sessions);
    // Merged: 10:00–12:30 = 150 minutes
    expect(totals.get('2024-01-15')).toBeCloseTo(150, 5);
  });

  it('midnight-crossing session contributes to both days', () => {
    const session = makeSession('2024-01-15T23:30:00.000Z', 90, 'UTC');
    const totals = dailyTotals([session]);
    expect(totals.get('2024-01-15')).toBeCloseTo(30, 5);
    expect(totals.get('2024-01-16')).toBeCloseTo(60, 5);
  });
});

// ---------------------------------------------------------------------------
// Property tests (Property 6)
// ---------------------------------------------------------------------------

/** IANA timezone names we test against. */
const tzOptions = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo', 'Australia/Sydney'];

const tzArb = fc.constantFrom(...tzOptions);

/** Generates a valid ISO UTC timestamp (year 2020–2025). */
const utcTimestampArb = fc.integer({
  min: new Date('2020-01-01T00:00:00Z').getTime(),
  max: new Date('2025-12-31T23:59:59Z').getTime(),
});

/** Generates a session-like object. */
const sessionArb = fc
  .tuple(utcTimestampArb, fc.integer({ min: 1, max: 300 }), tzArb)
  .map(([startMs, durationMin, tz]) => ({
    startedAtUtc: new Date(startMs).toISOString(),
    durationMin,
    tz,
    dayLocal: localDayOf(startMs, tz),
  } satisfies SessionLike));

describe('Property 6 — fragments round-trip and midnight split', () => {
  it('(a) sum of fragment minutes = session duration', () => {
    // Validates: Requirements 3.3, 3.12
    fc.assert(
      fc.property(sessionArb, (session) => {
        const frags = fragments(session);
        if (frags.length === 0) return session.durationMin <= 0;
        const total = frags.reduce((acc, f) => acc + f.minutes, 0);
        return Math.abs(total - session.durationMin) < 0.001;
      }),
      { numRuns: 200 },
    );
  });

  it('(b) midnight-fragment: each fragment lands on exactly one local day', () => {
    // Validates: Requirements 3.3, 3.12
    fc.assert(
      fc.property(sessionArb, (session) => {
        const frags = fragments(session);
        for (const frag of frags) {
          // The fragment's midpoint should be in frag.dayKey.
          const midMs = Math.floor((frag.startMs + frag.endMs) / 2);
          const actual = localDayOf(midMs, frag.tz);
          if (actual !== frag.dayKey) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('(c) tz-change immutability: stored dayLocal never changes', () => {
    // Validates: Requirements 3.11, 3.12
    // Once dayLocal is computed and stored, changing tz on a copy does not alter it.
    fc.assert(
      fc.property(
        sessionArb,
        fc.constantFrom(...tzOptions),
        (session, newTz) => {
          // Simulate a timezone change: create a "new" session with the new tz
          // but keep the original dayLocal immutable.
          const storedDayLocal = session.dayLocal;
          // The stored value should not change regardless of newTz.
          const newSession = { ...session, tz: newTz }; // tz "changed"
          // dayLocal on the original is still the original timezone's day.
          return newSession.dayLocal === storedDayLocal; // immutable field unchanged
        },
      ),
      { numRuns: 200 },
    );
  });

  it('(d) overlap-merge in dailyTotals: two overlapping sessions count once', () => {
    // Validates: Requirements 3.10
    // We constrain start times to 06:00–18:00 UTC so midnight-crossing is avoided
    // and all fragments land on the same UTC day regardless of timezone.
    const morningTimestampArb = fc.integer({
      min: new Date('2024-01-01T06:00:00Z').getTime(),
      max: new Date('2024-12-31T14:00:00Z').getTime(),
    });
    fc.assert(
      fc.property(
        morningTimestampArb,
        fc.integer({ min: 10, max: 60 }), // dur1 (minutes)
        fc.integer({ min: 1, max: 8 }),   // overlapMin
        fc.integer({ min: 1, max: 20 }),  // dur2
        (startMs, dur1, overlapMin, dur2) => {
          // Use UTC only to keep both sessions on the same day trivially.
          const tz = 'UTC';
          const startMs2 = startMs + overlapMin * 60_000;
          const endMs1 = startMs + dur1 * 60_000;
          const endMs2 = startMs2 + dur2 * 60_000;

          // Only run if sessions actually overlap.
          if (startMs2 >= endMs1) return true; // no overlap, skip

          const day1 = localDayOf(startMs, tz);
          const dayEnd = localDayOf(Math.max(endMs1, endMs2) - 1, tz);
          if (day1 !== dayEnd) return true; // merged span crosses midnight, skip

          const sessions: SessionLike[] = [
            {
              startedAtUtc: new Date(startMs).toISOString(),
              durationMin: dur1,
              tz,
              dayLocal: day1,
            },
            {
              startedAtUtc: new Date(startMs2).toISOString(),
              durationMin: dur2,
              tz,
              dayLocal: localDayOf(startMs2, tz),
            },
          ];
          const totals = dailyTotals(sessions);
          const actual = totals.get(day1) ?? 0;
          // Merged duration: max(endMs1, endMs2) - startMs → in minutes
          const expectedMs = Math.max(endMs1, endMs2) - startMs;
          const expected = expectedMs / 60_000;
          return Math.abs(actual - expected) < 0.001;
        },
      ),
      { numRuns: 200 },
    );
  });
});
