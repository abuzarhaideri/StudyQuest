/**
 * StudyQuest API — Hono app on Cloudflare Workers.
 * Scaffolded in task 1.1; middleware, routes and services arrive in Phase 5.
 */
import {
  API_BASE_PATH,
  MAX_DAILY_MINUTES,
  MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY,
  type DailySummary,
  type LeaderboardEntry,
} from '@studyquest/shared';

export const API_WORKER_NAME = 'studyquest-api';

/** Shared contract constants referenced by the future route handlers. */
export const SUMMARY_LIMITS = {
  maxMinutes: MAX_DAILY_MINUTES,
  maxSubmissionsPerUtcDay: MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY,
} as const;

export const API_ROUTES_BASE = API_BASE_PATH;

/**
 * Public-only serializer for leaderboard rows (9.3, 14.5).
 * Placeholder until Phase 6; proves the shared types compile in the Worker.
 */
export function toLeaderboardEntry(row: {
  rank: number;
  displayName: string;
  username: string;
  xp: number;
  currentStreak: number;
}): LeaderboardEntry {
  return {
    rank: row.rank,
    displayName: row.displayName,
    username: row.username,
    xp: row.xp,
    currentStreak: row.currentStreak,
  };
}

/** Shape of the only study-derived payload ever accepted (8.6, 14.3). */
export type IncomingDailySummary = DailySummary;
