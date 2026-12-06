/**
 * Shared gamification and study-tracking constants.
 *
 * Single source of truth so the web app's local display math and the
 * API's server-authoritative XP/streak projection cannot drift
 * (design §Business Logic; Requirements 8.1–8.3, 5.1).
 */

/** Minutes required for a local calendar day to qualify (6 hours). */
export const QUALIFYING_MINUTES = 360 as const;

/** XP awarded for every qualifying day. */
export const XP_PER_QUALIFYING_DAY = 10 as const;

/** Bonus XP awarded at every 7-consecutive-qualifying-day milestone. */
export const STREAK_BONUS_XP = 50 as const;

/** Qualifying-day run length between bonus milestones. */
export const STREAK_BONUS_INTERVAL_DAYS = 7 as const;

/** Focus timer presets, in minutes (Requirement 5.1). */
export const TIMER_PRESETS = [30, 45, 60, 90] as const;

export type TimerPreset = (typeof TIMER_PRESETS)[number];

/** Hard upper bound of self-reported study minutes for one local day. */
export const MAX_DAILY_MINUTES = 1440 as const;

/** Maximum daily-summary submissions per user per UTC day (8.10). */
export const MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY = 20 as const;

/** API base path served by the Cloudflare Worker. */
export const API_BASE_PATH = '/v1' as const;
