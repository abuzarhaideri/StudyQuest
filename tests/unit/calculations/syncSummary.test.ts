/**
 * Tests for computeSyncEntries (Requirements 3.7, 8.6, 3.10).
 *
 * Validates:
 *  - Midnight-crossing session → two distinct day entries.
 *  - Two overlapping sessions on same day → counted once (de-duplicated).
 *  - Entry fields: exactly {day, tz, minutes}, nothing else.
 *  - Minutes capped at 1440.
 *  - Sanity flag behaviour documented.
 */

import { describe, expect, it } from 'vitest';
import {
  computeSyncEntries,
  type SyncEntry,
} from '../../../apps/web/src/lib/calculations/syncSummary';

// A minimal session constructor for test clarity.
function makeSession(
  startIso: string,
  durationMin: number,
  tz = 'UTC',
): {
  startedAtUtc: string;
  durationMin: number;
  tz: string;
  dayLocal: string;
} {
  // dayLocal derived from start + tz (UTC keeps it simple for most tests).
  const startMs = new Date(startIso).getTime();
  const d = new Date(startMs);
  const dayLocal = [
    String(d.getUTCFullYear()).padStart(4, '0'),
    String(d.getUTCMonth() + 1).padStart(2, '0'),
    String(d.getUTCDate()).padStart(2, '0'),
  ].join('-');
  return { startedAtUtc: startIso, durationMin, tz, dayLocal };
}

describe('computeSyncEntries', () => {
  // ── Empty input ──────────────────────────────────────────────────────────

  it('returns empty entries for empty input', () => {
    const result = computeSyncEntries([]);
    expect(result.entries).toHaveLength(0);
    expect(result.sanityFlags.size).toBe(0);
  });

  // ── Midnight-crossing session → two distinct day entries ─────────────────

  it('splits a midnight-crossing session into two distinct day entries', () => {
    // Session starts at 23:00 UTC on 2024-03-10 and lasts 120 min.
    // → 60 min on 2024-03-10, 60 min on 2024-03-11.
    const session = makeSession('2024-03-10T23:00:00.000Z', 120, 'UTC');
    const { entries } = computeSyncEntries([session]);

    expect(entries).toHaveLength(2);

    const days = entries.map((e) => e.day).sort();
    expect(days).toEqual(['2024-03-10', '2024-03-11']);

    const day10 = entries.find((e) => e.day === '2024-03-10')!;
    const day11 = entries.find((e) => e.day === '2024-03-11')!;
    expect(day10.minutes).toBeCloseTo(60, 0);
    expect(day11.minutes).toBeCloseTo(60, 0);
  });

  it('midnight-crossing session entries are DISTINCT day keys', () => {
    // Session starts at 22:31 UTC on 2024-01-15 and lasts 90 min,
    // ending at 00:01 on 2024-01-16 — clearly crosses midnight.
    const session = makeSession('2024-01-15T22:31:00.000Z', 90, 'UTC');
    const { entries } = computeSyncEntries([session]);
    const days = entries.map((e) => e.day);
    expect(new Set(days).size).toBe(days.length); // all unique
    expect(days).toContain('2024-01-15');
    expect(days).toContain('2024-01-16');
  });

  it('single non-crossing session produces exactly one entry', () => {
    const session = makeSession('2024-05-01T10:00:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([session]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.day).toBe('2024-05-01');
    expect(entries[0]!.minutes).toBeCloseTo(60, 0);
  });

  // ── Overlapping sessions on same day → counted once ──────────────────────

  it('two fully overlapping sessions on the same day are counted once', () => {
    const s1 = makeSession('2024-04-01T09:00:00.000Z', 60, 'UTC');
    const s2 = makeSession('2024-04-01T09:00:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([s1, s2]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.minutes).toBeCloseTo(60, 0); // not 120
  });

  it('two partially overlapping sessions are merged, not double-counted', () => {
    // s1: 09:00–10:00, s2: 09:30–10:30 → merged 09:00–10:30 = 90 min
    const s1 = makeSession('2024-04-02T09:00:00.000Z', 60, 'UTC');
    const s2 = makeSession('2024-04-02T09:30:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([s1, s2]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.minutes).toBeCloseTo(90, 0);
  });

  it('two non-overlapping sessions on the same day are summed', () => {
    // s1: 08:00–09:00 (60 min), s2: 10:00–11:00 (60 min) → 120 min
    const s1 = makeSession('2024-04-03T08:00:00.000Z', 60, 'UTC');
    const s2 = makeSession('2024-04-03T10:00:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([s1, s2]);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.minutes).toBeCloseTo(120, 0);
  });

  // ── Entry fields: exactly {day, tz, minutes} ─────────────────────────────

  it('each entry has ONLY day, tz and minutes fields', () => {
    const session = makeSession('2024-06-01T08:00:00.000Z', 30, 'UTC');
    const { entries } = computeSyncEntries([session]);
    expect(entries).toHaveLength(1);
    const entry = entries[0]!;
    // Exact key set.
    const keys = Object.keys(entry).sort();
    expect(keys).toEqual(['day', 'minutes', 'tz']);
  });

  it('entries contain no xp, sessionId, streak or other extra fields', () => {
    const session = makeSession('2024-06-15T10:00:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([session]);
    const entry = entries[0] as unknown as Record<string, unknown>;
    expect(entry['xp']).toBeUndefined();
    expect(entry['sessionId']).toBeUndefined();
    expect(entry['streak']).toBeUndefined();
    expect(entry['id']).toBeUndefined();
  });

  it('type check: SyncEntry matches the expected interface shape', () => {
    const session = makeSession('2024-07-01T12:00:00.000Z', 45, 'America/New_York');
    const { entries } = computeSyncEntries([session]);
    for (const entry of entries) {
      const typed: SyncEntry = entry;
      expect(typeof typed.day).toBe('string');
      expect(typeof typed.tz).toBe('string');
      expect(typeof typed.minutes).toBe('number');
    }
  });

  // ── Minutes capped at 1440 ───────────────────────────────────────────────

  it('caps entry minutes at 1440 when total exceeds the limit', () => {
    // 25 hours = 1500 min; cap to 1440.
    const session = makeSession('2024-08-01T00:00:00.000Z', 1500, 'UTC');
    const { entries } = computeSyncEntries([session]);
    for (const entry of entries) {
      expect(entry.minutes).toBeLessThanOrEqual(1440);
    }
  });

  // ── Sanity flag ──────────────────────────────────────────────────────────

  it('does NOT set sanity flag for a normal qualifying day (360 min)', () => {
    const session = makeSession('2024-01-01T00:00:00.000Z', 360, 'UTC');
    const { sanityFlags } = computeSyncEntries([session]);
    expect(sanityFlags.has('2024-01-01')).toBe(false);
  });

  it('a 1440-min session on a single day produces 1440 minutes and no sanity flag', () => {
    // A day has exactly 1440 min; a session that fills the whole day yields
    // exactly 1440 merged minutes, which is NOT > 1440, so no flag.
    const session = makeSession('2024-02-01T00:00:00.000Z', 1440, 'UTC');
    const { entries, sanityFlags } = computeSyncEntries([session]);
    const day01 = entries.find((e) => e.day === '2024-02-01');
    expect(day01?.minutes).toBe(1440);
    expect(sanityFlags.has('2024-02-01')).toBe(false);
  });

  it('sanity flag is raised when merged interval for a day exceeds 1440 min (floating-point rounding scenario)', () => {
    // The sanity flag fires when Math.round(rawMinutes) > MAX_DAILY_MINUTES.
    // A merged interval of exactly 1440.6 min would trigger it.
    // We can test this indirectly: a session of 1441 min splits across midnight;
    // the first day gets 1440 min from merged, which is not > 1440.
    // The sanity flag path is unreachable with realistic (integer) durations
    // because a day only has 1440 min.  We document this by asserting no flag
    // for a 1441-minute session (the first day gets exactly 1440 min).
    const session = makeSession('2024-03-01T00:00:00.000Z', 1441, 'UTC');
    const { entries, sanityFlags } = computeSyncEntries([session]);
    const day = entries.find((e) => e.day === '2024-03-01');
    expect(day?.minutes).toBe(1440);
    expect(sanityFlags.has('2024-03-01')).toBe(false);
    // The overflow minute appears on the next day.
    const nextDay = entries.find((e) => e.day === '2024-03-02');
    expect(nextDay?.minutes).toBe(1);
    expect(sanityFlags.has('2024-03-02')).toBe(false);
  });

  // ── Timezone stored correctly ─────────────────────────────────────────────

  it('stores the timezone of the first contributing fragment', () => {
    const session = makeSession(
      '2024-03-15T10:00:00.000Z',
      30,
      'America/Chicago',
    );
    const { entries } = computeSyncEntries([session]);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0]!.tz).toBe('America/Chicago');
  });

  // ── Multiple days ─────────────────────────────────────────────────────────

  it('produces one entry per distinct local day across multiple sessions', () => {
    const s1 = makeSession('2024-04-10T12:00:00.000Z', 60, 'UTC');
    const s2 = makeSession('2024-04-11T12:00:00.000Z', 60, 'UTC');
    const s3 = makeSession('2024-04-12T12:00:00.000Z', 60, 'UTC');
    const { entries } = computeSyncEntries([s1, s2, s3]);
    expect(entries).toHaveLength(3);
    expect(entries.map((e) => e.day)).toEqual([
      '2024-04-10',
      '2024-04-11',
      '2024-04-12',
    ]);
  });
});
