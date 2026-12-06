import { describe, expect, it } from 'vitest';
import {
  MAX_DAILY_MINUTES,
  QUALIFYING_MINUTES,
  STREAK_BONUS_INTERVAL_DAYS,
  STREAK_BONUS_XP,
  TIMER_PRESETS,
  XP_PER_QUALIFYING_DAY,
} from '@studyquest/shared';

describe('shared study constants (smoke)', () => {
  it('six hours of study equals 360 qualifying minutes', () => {
    expect(QUALIFYING_MINUTES).toBe(360);
  });

  it('a qualifying day awards 10 XP', () => {
    expect(XP_PER_QUALIFYING_DAY).toBe(10);
  });

  it('every 7 consecutive qualifying days award a 50 XP bonus', () => {
    expect(STREAK_BONUS_INTERVAL_DAYS).toBe(7);
    expect(STREAK_BONUS_XP).toBe(50);
  });

  it('timer presets are exactly 30, 45, 60 and 90 minutes', () => {
    expect([...TIMER_PRESETS]).toEqual([30, 45, 60, 90]);
  });

  it('caps one local day at 1440 minutes', () => {
    expect(MAX_DAILY_MINUTES).toBe(1440);
  });
});
