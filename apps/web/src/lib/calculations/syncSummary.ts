/**
 * syncSummary — pure computation of sync-queue entries from study sessions.
 *
 * Column contract for each SyncEntry: { day, tz, minutes } ONLY.
 * No xp, no streak, no sessionId, no other fields (Requirements 8.6, 14.3).
 *
 * Algorithm (Design §Business Logic, Day Identity Policy §1):
 *  1. Split each session into per-day fragments at local-midnight boundaries.
 *  2. Merge overlapping UTC intervals per local day.
 *  3. Sum fragment minutes per day.
 *  4. Cap at MAX_DAILY_MINUTES (1440); flag days where the raw sum exceeds it.
 *
 * A session that crosses local midnight contributes exactly two distinct
 * day entries (one for each side of the boundary).
 *
 * Requirements: 3.7, 8.6, 3.10.
 */

import { MAX_DAILY_MINUTES } from '@studyquest/shared';
import type { SessionLike } from './dailyTotals';
import { fragments } from './dailyTotals';
import { mergedIntervals } from './intervals';

/** The only fields that may be queued for cloud sync (Requirements 8.6, 14.3). */
export interface SyncEntry {
  day: string; // 'YYYY-MM-DD'
  tz: string; // IANA identifier recorded with this day
  minutes: number; // 0..1440, de-overlapped
}

export interface SyncResult {
  entries: SyncEntry[];
  /**
   * Days where the raw (un-capped) fragment total exceeded MAX_DAILY_MINUTES.
   * Surfaced as a data-sanity indicator (Requirement 3.7).
   */
  sanityFlags: Set<string>;
}

/**
 * Computes sync entries from a session array.
 *
 * Pure — no Dexie, no browser APIs.
 *
 * @param sessions  Array of sessions (fields: startedAtUtc, durationMin, tz, dayLocal).
 */
export function computeSyncEntries(sessions: SessionLike[]): SyncResult {
  if (sessions.length === 0) {
    return { entries: [], sanityFlags: new Set() };
  }

  // --- Step 1: collect all fragments, grouped by local day key ---
  // We need to track the tz for each day (use the tz of the first
  // fragment contributing to that day, consistent with Day Identity
  // Policy §1 and sync-queue design).
  const fragmentsByDay = new Map<
    string,
    { startMs: number; endMs: number }[]
  >();
  const tzByDay = new Map<string, string>();

  for (const session of sessions) {
    const frags = fragments(session);
    for (const frag of frags) {
      if (!tzByDay.has(frag.dayKey)) {
        tzByDay.set(frag.dayKey, frag.tz);
      }
      const existing = fragmentsByDay.get(frag.dayKey) ?? [];
      existing.push({ startMs: frag.startMs, endMs: frag.endMs });
      fragmentsByDay.set(frag.dayKey, existing);
    }
  }

  // --- Step 2 & 3: merge overlapping intervals per day, sum minutes ---
  const sanityFlags = new Set<string>();
  const entries: SyncEntry[] = [];

  for (const [day, intervals] of fragmentsByDay) {
    const merged = mergedIntervals(intervals);
    const rawMinutes = merged.reduce(
      (acc, iv) => acc + (iv.endMs - iv.startMs) / 60_000,
      0,
    );

    if (rawMinutes > MAX_DAILY_MINUTES) {
      sanityFlags.add(day);
    }

    const minutes = Math.min(MAX_DAILY_MINUTES, Math.round(rawMinutes));
    const tz = tzByDay.get(day) ?? 'UTC';

    entries.push({ day, tz, minutes });
  }

  // Sort entries by day key for deterministic output.
  entries.sort((a, b) => a.day.localeCompare(b.day));

  return { entries, sanityFlags };
}
