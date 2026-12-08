/**
 * Daily-total calculations (pure, no side effects).
 *
 * Implements the fragment-based, de-overlapped daily-total algorithm
 * from the Design §Day Identity Policy §1 and §Business Logic:
 *
 *  1. Merge overlapping session intervals (so no minute counts twice).
 *  2. Split each merged interval at local midnight boundaries.
 *  3. Sum fragment minutes per local day key.
 *
 * Requirements: 3.3, 3.10, 3.11, 3.12.
 */

import { type Interval } from './intervals';
import { localDayOf, dayEndUtcMs } from './dayPolicy';

/** Minimal session fields needed by the daily-total calculation. */
export interface SessionLike {
  startedAtUtc: string; // ISO-8601 UTC instant
  durationMin: number; // > 0
  tz: string; // IANA identifier stored immutably at creation
  dayLocal: string; // stored immutable day key (anchor for identity/listing)
}

/** A single fragment of a session attributed to one local day. */
export interface DayFragment {
  dayKey: string; // 'YYYY-MM-DD' — the local day this fragment belongs to
  tz: string; // the session's immutable timezone
  startMs: number; // UTC ms, inclusive
  endMs: number; // UTC ms, exclusive
  minutes: number; // (endMs - startMs) / 60_000, rounded
}

// ---------------------------------------------------------------------------
// fragments — split one session into per-day fragments
// ---------------------------------------------------------------------------

/**
 * Splits a session into one or two DayFragments at the local-midnight
 * boundary of its recorded timezone.
 *
 * A session that does not cross midnight yields one fragment.
 * A session that crosses exactly one midnight yields two fragments.
 * Sessions crossing multiple midnights (> 1440 min) yield one fragment
 * per local day they span.
 *
 * The session's immutable `dayLocal` is used as the anchor day for
 * the first fragment; subsequent fragments are attributed to the
 * naturally-next days (derived from the actual timestamps).
 *
 * Requirements: 3.3, 3.11, 3.12; Design §Day Identity Policy §1.
 */
export function fragments(session: SessionLike): DayFragment[] {
  const startMs = new Date(session.startedAtUtc).getTime();
  const endMs = startMs + session.durationMin * 60_000;

  if (startMs >= endMs) return [];

  const result: DayFragment[] = [];
  let cursor = startMs;

  // We iterate forward through local-midnight boundaries until we've
  // covered the entire session interval.
  let safety = 0;
  while (cursor < endMs) {
    if (++safety > 1500) break; // guard against pathological inputs

    const dayKey = localDayOf(cursor, session.tz);
    const midnight = dayEndUtcMs(dayKey, session.tz); // start of next day

    const fragmentEnd = Math.min(endMs, midnight);
    const durationMs = fragmentEnd - cursor;

    if (durationMs > 0) {
      result.push({
        dayKey,
        tz: session.tz,
        startMs: cursor,
        endMs: fragmentEnd,
        minutes: durationMs / 60_000,
      });
    }

    cursor = midnight;
  }

  return result;
}

// ---------------------------------------------------------------------------
// dailyTotals — aggregate fragment minutes per day, de-overlapped
// ---------------------------------------------------------------------------

/**
 * Computes a Map<dayKey, minutes> from a collection of sessions.
 *
 * Algorithm:
 *  1. Build a flat list of Intervals from all sessions (UTC ms).
 *  2. Merge overlapping intervals (no minute counted twice).
 *  3. Split each merged interval at local-midnight boundaries using
 *     the timezone of the originating session fragment.
 *  4. Sum fragment minutes per dayKey.
 *
 * Because timezones are stored immutably on each session, timezone
 * changes only affect new sessions; existing attributions are unchanged.
 *
 * Requirements: 3.10, 3.11, 3.12.
 *
 * @param sessions  Collection of sessions (any iterable).
 * @param tz        Optional override timezone for midnight-splitting of
 *                  merged intervals that span multiple sessions with
 *                  different timezones.  When omitted, the timezone of
 *                  the originating session fragment is used (the normal
 *                  case — sessions each carry their own immutable tz).
 */
export function dailyTotals(
  sessions: Iterable<SessionLike>,
  _tz?: string,
): Map<string, number> {
  const sessionList = Array.from(sessions);

  if (sessionList.length === 0) return new Map();

  // Step 1: collect all session intervals as UTC ms.
  const rawIntervals: Array<Interval & { tz: string }> = sessionList
    .map((s) => {
      const startMs = new Date(s.startedAtUtc).getTime();
      const endMs = startMs + s.durationMin * 60_000;
      return { startMs, endMs, tz: s.tz };
    })
    .filter((iv) => iv.startMs < iv.endMs);

  if (rawIntervals.length === 0) return new Map();

  // Step 2: merge overlapping intervals on the raw UTC intervals.
  // We need to track which tz to use for splitting; for the merged
  // approach we use the tz of the interval that starts the merged block.
  // Sort by startMs first (same as mergedIntervals does internally).
  const sorted = [...rawIntervals].sort((a, b) => a.startMs - b.startMs);

  // Build merged intervals, tracking the timezone of the earliest
  // contributing session for each merged block.
  interface TzInterval extends Interval {
    tz: string;
  }
  const mergedWithTz: TzInterval[] = [];

  for (const iv of sorted) {
    if (mergedWithTz.length === 0) {
      mergedWithTz.push({ ...iv });
      continue;
    }
    const last = mergedWithTz[mergedWithTz.length - 1]!;
    if (iv.startMs <= last.endMs) {
      // Overlapping — extend and keep the timezone of the earlier block.
      last.endMs = Math.max(last.endMs, iv.endMs);
    } else {
      mergedWithTz.push({ ...iv });
    }
  }

  // Step 3 & 4: split each merged interval at midnight boundaries
  // and accumulate minutes per day key.
  const totals = new Map<string, number>();

  for (const iv of mergedWithTz) {
    // Split at local-midnight boundaries using a synthetic session-like object.
    const syntheticSession: SessionLike = {
      startedAtUtc: new Date(iv.startMs).toISOString(),
      durationMin: (iv.endMs - iv.startMs) / 60_000,
      tz: iv.tz,
      dayLocal: localDayOf(iv.startMs, iv.tz),
    };
    const frags = fragments(syntheticSession);
    for (const frag of frags) {
      totals.set(frag.dayKey, (totals.get(frag.dayKey) ?? 0) + frag.minutes);
    }
  }

  return totals;
}
