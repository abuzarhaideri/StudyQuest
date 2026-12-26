/**
 * Shared Zod request schemas, used by the web forms and by the API, which
 * validates every request with them (13.3).
 *
 * No schema has an `xp` or `streak` field: the server derives both from study
 * minutes and never accepts them from a client (8.6, 14.7).
 */
import { z } from 'zod';
import { isValidTimezone } from '../calculations/dayPolicy.ts';
import { MAX_DAILY_MINUTES } from '../constants/index.ts';

function isRealDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const localDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine(isRealDate, 'Enter a real calendar date.')
  .refine((value) => value >= '2000-01-01', 'Dates before 2000 are not supported.');

const timezone = z
  .string()
  .max(64)
  .refine(isValidTimezone, 'Unknown IANA timezone identifier.');

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{3,30}$/,
    'Use 3-30 characters: lowercase letters, digits or underscores.',
  );

const displayName = z
  .string()
  .trim()
  .min(1, 'Enter a display name.')
  .max(50, 'Use at most 50 characters.');

const existingUsername = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter your username.')
  .max(30);

/** What people type. Passwords stay in the browser; requests carry `passwordKey`. */
export const RegisterForm = z.object({
  username,
  displayName,
  password: z
    .string()
    .min(10, 'Use at least 10 characters.')
    .max(128, 'Use at most 128 characters.'),
});

export const LoginForm = z.object({
  username: existingUsername,
  password: z.string().min(1, 'Enter your password.').max(128),
});

/** 32 bytes computed from the password in the browser, as unpadded base64url. */
const passwordKey = z
  .string()
  .regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/, 'Not a password key.');

// Strict, so that a client which sends the password itself fails at once.
export const RegisterRequest = z.strictObject({ username, displayName, passwordKey });
export const LoginRequest = z.strictObject({ username: existingUsername, passwordKey });

export const DisplayNamePatch = z.object({ displayName });

/** Local date, timezone and total minutes: nothing else is ever accepted (8.6). */
export const DailySummaryRequest = z.strictObject({
  day: localDate,
  tz: timezone,
  minutes: z.number().int().min(0).max(MAX_DAILY_MINUTES),
});

export const GroupCreate = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a group name.')
    .max(50, 'Use at most 50 characters.'),
});

export const GroupJoin = z.object({
  joinCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z2-7]{8,16}$/, 'Join codes are 8-16 letters and digits 2-7.'),
});

export const FriendRequest = z.object({ username });

export const LeaderboardQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

export type RegisterForm = z.infer<typeof RegisterForm>;
export type LoginForm = z.infer<typeof LoginForm>;
export type RegisterRequest = z.infer<typeof RegisterRequest>;
export type LoginRequest = z.infer<typeof LoginRequest>;
export type DisplayNamePatch = z.infer<typeof DisplayNamePatch>;
export type DailySummaryRequest = z.infer<typeof DailySummaryRequest>;
export type GroupCreate = z.infer<typeof GroupCreate>;
export type GroupJoin = z.infer<typeof GroupJoin>;
export type FriendRequest = z.infer<typeof FriendRequest>;
export type LeaderboardQuery = z.infer<typeof LeaderboardQuery>;
