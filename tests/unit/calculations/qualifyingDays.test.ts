/**
 * Tests for qualifying-day and XP modules (Properties 1 & 2).
 *
 * Property 1: isQualifyingDay(m) iff m >= 360; monotone non-decreasing in m.
 * Property 2: xpForDay is 0 or XP_PER_QUALIFYING_DAY;
 *             totalXp = sum(xpForDay(d)) for all days + streakBonuses.
 *
 * Validates: Requirements 8.1, 8.2
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { QUALIFYING_MINUTES, XP_PER_QUALIFYING_DAY } from '@studyquest/shared';
import {
  isQualifyingDay,
  qualifyingDaysFromHistory,
} from '../../../apps/web/src/lib/calculations/qualifyingDays';
import { xpForDay, totalXpForHistory } from '../../../apps/web/src/lib/calculations/xp';

// ---------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------

describe('isQualifyingDay — unit tests', () => {
  it('false for 0 minutes', () => {
    expect(isQualifyingDay(0)).toBe(false);
  });

  it('false for 359 minutes', () => {
    expect(isQualifyingDay(359)).toBe(false);
  });

  it('true for exactly 360 minutes', () => {
    expect(isQualifyingDay(360)).toBe(true);
  });

  it('true for 361 minutes', () => {
    expect(isQualifyingDay(361)).toBe(true);
  });

  it('true for large values', () => {
    expect(isQualifyingDay(1440)).toBe(true);
  });

  it(`QUALIFYING_MINUTES constant is ${QUALIFYING_MINUTES}`, () => {
    expect(QUALIFYING_MINUTES).toBe(360);
  });
});

describe('qualifyingDaysFromHistory', () => {
  it('empty map returns empty set', () => {
    expect(qualifyingDaysFromHistory(new Map())).toEqual(new Set());
  });

  it('only qualifying days are included', () => {
    const map = new Map([
      ['2024-01-01', 359],
      ['2024-01-02', 360],
      ['2024-01-03', 400],
    ]);
    const result = qualifyingDaysFromHistory(map);
    expect(result.has('2024-01-01')).toBe(false);
    expect(result.has('2024-01-02')).toBe(true);
    expect(result.has('2024-01-03')).toBe(true);
  });
});

describe('xpForDay', () => {
  it('returns 0 for non-qualifying day', () => {
    expect(xpForDay(0)).toBe(0);
    expect(xpForDay(359)).toBe(0);
  });

  it(`returns ${XP_PER_QUALIFYING_DAY} for qualifying day`, () => {
    expect(xpForDay(360)).toBe(XP_PER_QUALIFYING_DAY);
    expect(xpForDay(1440)).toBe(XP_PER_QUALIFYING_DAY);
  });
});

describe('totalXpForHistory', () => {
  it('empty map returns streakBonuses', () => {
    expect(totalXpForHistory(new Map(), 50)).toBe(50);
    expect(totalXpForHistory(new Map(), 0)).toBe(0);
  });

  it('3 qualifying days + 100 bonus = 130', () => {
    const map = new Map([
      ['2024-01-01', 400],
      ['2024-01-02', 400],
      ['2024-01-03', 400],
    ]);
    expect(totalXpForHistory(map, 100)).toBe(3 * XP_PER_QUALIFYING_DAY + 100);
  });
});

// ---------------------------------------------------------------------------
// Property 1: isQualifyingDay monotone threshold
// ---------------------------------------------------------------------------

describe('Property 1 — qualifying threshold', () => {
  it('strictly false at 359, true at 360', () => {
    expect(isQualifyingDay(359)).toBe(false);
    expect(isQualifyingDay(360)).toBe(true);
  });

  it('isQualifyingDay(m) iff m >= 360 (≥100 fast-check runs)', () => {
    // Validates: Requirement 8.1
    fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 2000 }),
        (m) => {
          return isQualifyingDay(m) === (m >= QUALIFYING_MINUTES);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('monotone non-decreasing: qualifying at m implies qualifying at m+1', () => {
    // Validates: Requirement 8.1
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1439 }),
        (m) => {
          if (isQualifyingDay(m)) return isQualifyingDay(m + 1);
          return true; // non-qualifying at m is fine
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ---------------------------------------------------------------------------
// Property 2: XP additivity
// ---------------------------------------------------------------------------

describe('Property 2 — daily XP additivity', () => {
  const dailyMapArb = fc
    .array(
      fc.tuple(
        fc.string({ minLength: 10, maxLength: 10 }),
        fc.integer({ min: 0, max: 1440 }),
      ),
      { minLength: 0, maxLength: 30 },
    )
    .map((entries) => new Map(entries));

  it('xpForDay is exactly 0 or XP_PER_QUALIFYING_DAY (≥100 fast-check runs)', () => {
    // Validates: Requirement 8.2
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1440 }), (minutes) => {
        const xp = xpForDay(minutes);
        return xp === 0 || xp === XP_PER_QUALIFYING_DAY;
      }),
      { numRuns: 200 },
    );
  });

  it('totalXp = sum(xpForDay(d)) + streakBonuses (≥100 fast-check runs)', () => {
    // Validates: Requirement 8.2
    fc.assert(
      fc.property(
        dailyMapArb,
        fc.integer({ min: 0, max: 1000 }),
        (map, bonuses) => {
          const expected =
            Array.from(map.values()).reduce((acc, m) => acc + xpForDay(m), 0) + bonuses;
          return totalXpForHistory(map, bonuses) === expected;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('adding one session can only keep or raise its day qualifying status', () => {
    // Validates: Requirement 3.4 (re-qualifying)
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 400 }),
        fc.integer({ min: 1, max: 100 }),
        (existing, added) => {
          const before = isQualifyingDay(existing);
          const after = isQualifyingDay(existing + added);
          // Adding minutes can only keep or improve qualifying status.
          return !before || after;
        },
      ),
      { numRuns: 200 },
    );
  });
});
