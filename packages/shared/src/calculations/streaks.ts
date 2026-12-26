/**
 * Qualifying-day, XP and streak math (pure).
 *
 * The web app runs this over the local session history and the API runs it over
 * the stored daily summaries, so a user's own dashboard and the leaderboard can
 * never disagree about the rules (Requirements 8.1-8.5, 8.7, 8.13).
 */
import {
  QUALIFYING_MINUTES,
  STREAK_BONUS_INTERVAL_DAYS,
  STREAK_BONUS_XP,
  XP_PER_QUALIFYING_DAY,
} from '../constants/index.ts';
import type { DailySummary } from '../types/index.ts';
import { dayEndUtcMs, daysAdjacent, nextDayKey } from './dayPolicy.ts';

/** A maximal run of consecutive qualifying days. */
export interface StreakRun {
  length: number;
  lastDay: string;
  lastTz: string;
}

export interface XpAward {
  day: string;
  kind: 'qualifying_day' | 'streak_bonus';
  xp: number;
}

export interface Progress {
  /** Every XP award the history earns: one per qualifying day, one per 7-day milestone. */
  awards: XpAward[];
  totalXp: number;
  longestStreak: number;
  /** The most recent run, whether or not it is still alive; null without qualifying days. */
  latestRun: StreakRun | null;
}

export function isQualifyingDay(minutes: number): boolean {
  return minutes >= QUALIFYING_MINUTES;
}

/**
 * Derives awards and streak runs from a full set of day totals. Days may arrive
 * in any order; each day key must appear at most once.
 */
export function computeProgress(days: readonly DailySummary[]): Progress {
  const qualifying = days
    .filter((entry) => isQualifyingDay(entry.minutes))
    .sort((a, b) => (a.day < b.day ? -1 : 1));

  const awards: XpAward[] = [];
  let run: StreakRun | null = null;
  let longestStreak = 0;

  for (const { day, tz } of qualifying) {
    const continues: boolean =
      run !== null && daysAdjacent(run.lastDay, run.lastTz, day, tz);
    run = { length: continues && run ? run.length + 1 : 1, lastDay: day, lastTz: tz };
    longestStreak = Math.max(longestStreak, run.length);

    awards.push({ day, kind: 'qualifying_day', xp: XP_PER_QUALIFYING_DAY });
    if (run.length % STREAK_BONUS_INTERVAL_DAYS === 0) {
      awards.push({ day, kind: 'streak_bonus', xp: STREAK_BONUS_XP });
    }
  }

  return {
    awards,
    totalXp: awards.reduce((sum, award) => sum + award.xp, 0),
    longestStreak,
    latestRun: run,
  };
}

/**
 * The instant a run stops counting as current. A run ending on day D survives
 * all of day D+1, because that day can still qualify, and lapses when D+1 ends
 * (Requirement 8.4).
 */
export function streakExpiresAt(run: StreakRun): number {
  return dayEndUtcMs(nextDayKey(run.lastDay), run.lastTz);
}

export function currentStreakAt(run: StreakRun | null, nowMs: number): number {
  return run !== null && nowMs < streakExpiresAt(run) ? run.length : 0;
}
