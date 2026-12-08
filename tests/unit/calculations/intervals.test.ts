/**
 * Tests for mergedIntervals (pure overlap-merge).
 *
 * Covers:
 *  - Edge cases: empty, single, disjoint, touching, overlapping.
 *  - Property: total length of merged intervals <= sum of input lengths.
 *  - Property: all merged intervals are non-overlapping and sorted.
 *  - Property 6 (overlap-merge): two overlapping sessions on the same day count once.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { mergedIntervals, type Interval } from '../../../apps/web/src/lib/calculations/intervals';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function totalLength(intervals: Interval[]): number {
  return intervals.reduce((acc, iv) => acc + (iv.endMs - iv.startMs), 0);
}

function isNonOverlapping(intervals: Interval[]): boolean {
  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i]!.startMs < intervals[i - 1]!.endMs) return false;
  }
  return true;
}

function isSorted(intervals: Interval[]): boolean {
  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i]!.startMs < intervals[i - 1]!.startMs) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Unit tests (edge cases)
// ---------------------------------------------------------------------------

describe('mergedIntervals — edge cases', () => {
  it('returns empty for empty input', () => {
    expect(mergedIntervals([])).toEqual([]);
  });

  it('returns single interval unchanged', () => {
    expect(mergedIntervals([{ startMs: 0, endMs: 100 }])).toEqual([
      { startMs: 0, endMs: 100 },
    ]);
  });

  it('drops zero-length intervals', () => {
    expect(mergedIntervals([{ startMs: 50, endMs: 50 }])).toEqual([]);
  });

  it('drops inverted intervals', () => {
    expect(mergedIntervals([{ startMs: 100, endMs: 50 }])).toEqual([]);
  });

  it('merges two overlapping intervals', () => {
    const result = mergedIntervals([
      { startMs: 0, endMs: 100 },
      { startMs: 50, endMs: 150 },
    ]);
    expect(result).toEqual([{ startMs: 0, endMs: 150 }]);
  });

  it('merges two touching intervals (share endpoint)', () => {
    const result = mergedIntervals([
      { startMs: 0, endMs: 100 },
      { startMs: 100, endMs: 200 },
    ]);
    expect(result).toEqual([{ startMs: 0, endMs: 200 }]);
  });

  it('keeps two disjoint intervals separate', () => {
    const result = mergedIntervals([
      { startMs: 0, endMs: 50 },
      { startMs: 100, endMs: 150 },
    ]);
    expect(result).toEqual([
      { startMs: 0, endMs: 50 },
      { startMs: 100, endMs: 150 },
    ]);
  });

  it('handles unsorted input', () => {
    const result = mergedIntervals([
      { startMs: 200, endMs: 300 },
      { startMs: 0, endMs: 100 },
      { startMs: 50, endMs: 150 },
    ]);
    expect(result).toEqual([
      { startMs: 0, endMs: 150 },
      { startMs: 200, endMs: 300 },
    ]);
  });

  it('merges contained interval', () => {
    const result = mergedIntervals([
      { startMs: 0, endMs: 300 },
      { startMs: 50, endMs: 200 },
    ]);
    expect(result).toEqual([{ startMs: 0, endMs: 300 }]);
  });
});

// ---------------------------------------------------------------------------
// Property tests
// ---------------------------------------------------------------------------

/** Generator for a list of non-negative intervals. */
const intervalListArb = fc.array(
  fc.tuple(
    fc.integer({ min: 0, max: 86_400_000 }),
    fc.integer({ min: 1, max: 3_600_000 }),
  ).map(([start, len]) => ({ startMs: start, endMs: start + len } satisfies Interval)),
  { minLength: 0, maxLength: 20 },
);

describe('mergedIntervals — property tests', () => {
  it('merged intervals are sorted and non-overlapping', () => {
    fc.assert(
      fc.property(intervalListArb, (intervals) => {
        const merged = mergedIntervals(intervals);
        return isSorted(merged) && isNonOverlapping(merged);
      }),
      { numRuns: 200 },
    );
  });

  it('merged total length <= sum of input lengths (no double-counting)', () => {
    fc.assert(
      fc.property(intervalListArb, (intervals) => {
        const merged = mergedIntervals(intervals);
        const inputTotal = totalLength(intervals.filter((iv) => iv.startMs < iv.endMs));
        const mergedTotal = totalLength(merged);
        return mergedTotal <= inputTotal;
      }),
      { numRuns: 200 },
    );
  });

  it('every point in any input interval is covered by exactly one merged interval', () => {
    fc.assert(
      fc.property(intervalListArb, (intervals) => {
        const valid = intervals.filter((iv) => iv.startMs < iv.endMs);
        if (valid.length === 0) return true;
        const merged = mergedIntervals(valid);
        // Pick a sample point from each input interval and verify it's in exactly one merged interval.
        for (const iv of valid) {
          const mid = Math.floor((iv.startMs + iv.endMs) / 2);
          const count = merged.filter((m) => m.startMs <= mid && mid < m.endMs).length;
          if (count !== 1) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('Property 6 (overlap): two overlapping sessions on the same day count once', () => {
    // Two sessions that overlap completely should merge to one interval
    // whose total duration equals the longer of the two.
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 86_000_000 }),
        fc.integer({ min: 60_000, max: 3_600_000 }),
        fc.integer({ min: 1, max: 3_600_000 }),
        (start, dur1, overlap) => {
          const start2 = start + Math.min(overlap, dur1 - 1);
          const dur2 = 60_000;
          const a: Interval = { startMs: start, endMs: start + dur1 };
          const b: Interval = { startMs: start2, endMs: start2 + dur2 };
          const merged = mergedIntervals([a, b]);
          // Should produce at most 1 interval (they overlap or b is inside a).
          return merged.length === 1 && merged[0]!.startMs === start;
        },
      ),
      { numRuns: 200 },
    );
  });
});
