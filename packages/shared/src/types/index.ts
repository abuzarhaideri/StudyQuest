/**
 * Shared API DTO types.
 *
 * Privacy boundary (9.3, 14.5): anything describing ANOTHER user carries only
 * username, display name, XP, current streak and the minutes studied in the current
 * month. Single days are never exposed, and neither are internal user ids, so routes
 * address people by username.
 */

/** The signed-in user's own account. */
export interface Account {
  id: string;
  username: string;
  displayName: string;
}

/** Any other user, as seen in search, friends and group member lists. */
export interface PublicUser {
  username: string;
  displayName: string;
}

export interface AccountResponse {
  user: Account;
}

/** GET /v1/auth/csrf. The same token is also set as the `sq_csrf` cookie. */
export interface CsrfResponse {
  csrfToken: string;
}

export interface UserSearchResponse {
  users: PublicUser[];
}

export interface FriendsResponse {
  friends: PublicUser[];
}

export interface FriendRequestsResponse {
  incoming: PublicUser[];
  outgoing: PublicUser[];
}

export interface FriendRequestResponse {
  /** 'accepted' when the other user had already sent a request. */
  status: 'pending' | 'accepted';
  user: PublicUser;
}

export interface GroupMember extends PublicUser {
  isOwner: boolean;
}

export interface Group {
  id: string;
  name: string;
  isOwner: boolean;
  memberCount: number;
  /** Present only for the owner, who shares and rotates it. */
  joinCode?: string;
}

export interface GroupsResponse {
  groups: Group[];
}

export interface GroupDetailResponse {
  group: Group;
  members: GroupMember[];
}

/** One ranked row of any leaderboard (global, friends or group). */
export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  username: string;
  xp: number;
  currentStreak: number;
  /** Self-reported minutes in the month the response names. */
  monthMinutes: number;
}

/** Every leaderboard response carries the self-reported marker (8.11, 9.1). */
export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  /** The month `monthMinutes` covers, 'YYYY-MM' (UTC). */
  month: string;
  selfReported: true;
}

/**
 * The minimal self-reported daily summary (8.6, 14.3), and the only
 * study-derived data that ever leaves the device.
 */
export interface DailySummary {
  /** Local calendar date, 'YYYY-MM-DD'. */
  day: string;
  /** IANA timezone identifier recorded for that local date. */
  tz: string;
  /** De-overlapped total study minutes for that local date, 0-1440. */
  minutes: number;
}

/** Response for POST /v1/sync/summary. */
export interface SummaryResponse {
  accepted: true;
  qualifying: boolean;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'USERNAME_TAKEN'
  | 'INVALID_JOIN_CODE'
  | 'INVALID_SUMMARY'
  | 'SUBMISSION_LIMIT_EXCEEDED'
  | 'RATE_LIMITED'
  | 'CSRF_INVALID'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

/** The one error envelope every API error uses (15.1). */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    fields?: Record<string, string>;
  };
}
