/**
 * Shared API DTO types (design §API Contracts).
 *
 * Privacy boundary (14.5, 9.3): public user / leaderboard shapes expose
 * only displayName, username, xp and currentStreak. XP and streak values
 * are always SERVER-computed from validated daily summaries (14.7) and
 * never appear in any client-submitted request DTO.
 */

/** Public account fields only — safe for leaderboard/search responses. */
export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
}

/** One ranked row of any leaderboard (global, friends or group). */
export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  username: string;
  /** Server-computed total XP. */
  xp: number;
  /** Server-computed current streak of qualifying days. */
  currentStreak: number;
}

/** Every leaderboard response carries the self-reported marker (8.11, 9.1). */
export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  selfReported: true;
}

/**
 * The minimal self-reported daily summary (8.6, 14.3):
 * local calendar date, the IANA timezone identifier recorded for that
 * date, and the total study minutes for that local date. Nothing else.
 */
export interface DailySummary {
  /** Local calendar date, 'YYYY-MM-DD'. */
  day: string;
  /** IANA timezone identifier active for that local date. */
  tz: string;
  /** De-overlapped total study minutes for that local date, 0–1440. */
  minutes: number;
}

/** Response for POST /v1/sync/summary. */
export interface SummaryResponse {
  accepted: true;
  /** Whether the submitted minutes form a qualifying day (≥ 360). */
  qualifying: boolean;
}

/** Typed error envelope shared by every API error response (15.1). */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

/** Successful daily-summary submission (8.9). */
export type SyncQueueEntry = DailySummary;
