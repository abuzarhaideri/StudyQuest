/**
 * Overlap removal (pure). Stored sessions may overlap despite the checks at
 * save time, and no minute may be counted twice (Requirement 3.10).
 */

/** Half-open time interval [startMs, endMs), Unix epoch ms. */
export interface Interval {
  startMs: number;
  endMs: number;
}

/**
 * Separates overlapping intervals into `unique` pieces, which together cover the
 * same time exactly once, and the `duplicate` pieces left over. The interval that
 * started first keeps the shared time (ties: the longer one). Every piece keeps the
 * other properties of its source, so that minutes can still be attributed to a
 * timezone and a subject afterwards.
 *
 * Returns new objects sorted by start; empty intervals are dropped.
 */
export function splitOverlaps<T extends Interval>(
  intervals: readonly T[],
): { unique: T[]; duplicate: T[] } {
  const sorted = [...intervals].sort(
    (a, b) => a.startMs - b.startMs || b.endMs - a.endMs,
  );

  const unique: T[] = [];
  const duplicate: T[] = [];
  let coveredUntil = -Infinity;
  for (const interval of sorted) {
    const { startMs, endMs } = interval;
    const boundary = Math.min(endMs, Math.max(startMs, coveredUntil));
    if (startMs < boundary) duplicate.push({ ...interval, endMs: boundary });
    if (boundary < endMs) unique.push({ ...interval, startMs: boundary });
    coveredUntil = Math.max(coveredUntil, endMs);
  }
  return { unique, duplicate };
}
