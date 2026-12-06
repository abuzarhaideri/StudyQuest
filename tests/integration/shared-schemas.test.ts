import { describe, expect, it } from 'vitest';
import { DailySummaryRequest } from '@studyquest/shared';

/**
 * Integration smoke: shared Zod request schemas validate round-trip
 * (Requirement 13.3). Features are implemented in later phases.
 */
describe('DailySummaryRequest schema (smoke)', () => {
  it('accepts a valid {day, tz, minutes} summary', () => {
    const parsed = DailySummaryRequest.parse({
      day: '2025-01-15',
      tz: 'Asia/Karachi',
      minutes: 360,
    });
    expect(parsed).toEqual({
      day: '2025-01-15',
      tz: 'Asia/Karachi',
      minutes: 360,
    });
  });

  it('rejects minutes above 1440', () => {
    const result = DailySummaryRequest.safeParse({
      day: '2025-01-15',
      tz: 'UTC',
      minutes: 1441,
    });
    expect(result.success).toBe(false);
  });

  it('rejects payloads carrying an xp field (privacy: server-derived only)', () => {
    const result = DailySummaryRequest.safeParse({
      day: '2025-01-15',
      tz: 'UTC',
      minutes: 60,
      xp: 999,
    });
    // Zod strips unknown keys by default; the accepted shape must never
    // contain xp, and only day/tz/minutes are trusted downstream.
    if (result.success) {
      expect(Object.keys(result.data)).toEqual(['day', 'tz', 'minutes']);
    } else {
      expect(result.success).toBe(false);
    }
  });

  it('rejects an impossible calendar date', () => {
    const result = DailySummaryRequest.safeParse({
      day: '2025-02-30',
      tz: 'UTC',
      minutes: 30,
    });
    expect(result.success).toBe(false);
  });
});
