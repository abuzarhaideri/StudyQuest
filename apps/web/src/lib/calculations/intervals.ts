/**
 * Interval merge utilities (pure, no side effects).
 *
 * Used for de-duplicating overlapping study-session intervals so that
 * no study minute is counted twice (Requirement 3.10, design §Business Logic).
 */

/** A half-open time interval [startMs, endMs). Both are Unix epoch ms. */
export interface Interval {
  startMs: number;
  endMs: number;
}

/**
 * Merge a list of possibly-overlapping intervals into the minimal
 * set of non-overlapping intervals sorted by startMs.
 *
 * Rules:
 * - Intervals where startMs >= endMs are dropped (zero-length / inverted).
 * - Two intervals [a,b) and [c,d) are merged when c <= b (they touch or overlap).
 * - The result is sorted ascending by startMs.
 *
 * Pure: allocates new objects, never mutates input.
 */
export function mergedIntervals(intervals: Interval[]): Interval[] {
  const valid = intervals.filter((iv) => iv.startMs < iv.endMs);
  if (valid.length === 0) return [];

  const sorted = [...valid].sort((a, b) => a.startMs - b.startMs);

  const result: Interval[] = [{ ...sorted[0]! }];

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i]!;
    const last = result[result.length - 1]!;

    if (current.startMs <= last.endMs) {
      // Overlapping or touching — extend the merged interval.
      last.endMs = Math.max(last.endMs, current.endMs);
    } else {
      result.push({ ...current });
    }
  }

  return result;
}
