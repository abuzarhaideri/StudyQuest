/**
 * Shared Zod request schemas (design §API Contracts).
 *
 * Requirement 13.3: every API request is validated with these schemas.
 * Requirement 8.6 / 14.7: NO schema contains an `xp` or `streak` (or any
 * reward/derived) field — the server derives XP and streaks from study
 * minutes. Only the fields listed here are ever accepted from clients.
 */
import { z } from 'zod';

const isoLocalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "day must be 'YYYY-MM-DD'")
  .refine((value) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (match === null) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1) return false;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return day <= daysInMonth;
  }, 'day must be a real calendar date');

const ianaTimezone = z
  .string()
  .min(1)
  .regex(
    /^(?:UTC|[A-Za-z_]+\/[A-Za-z0-9_+\-/]+)$/,
    'tz must be a valid IANA timezone identifier',
  );

export const RegisterRequest = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-z0-9_]+$/, 'username: 3-30 chars, lowercase letters, digits, _'),
  displayName: z.string().min(1).max(50),
  password: z.string().min(10),
});

export const LoginRequest = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const DisplayNamePatch = z.object({
  displayName: z.string().min(1).max(50),
});

/**
 * The minimal daily summary (8.6): local date, timezone identifier and
 * total study minutes ONLY. No xp, no streak, no session details.
 */
export const DailySummaryRequest = z.object({
  day: isoLocalDate,
  tz: ianaTimezone,
  minutes: z.number().int().min(0).max(1440),
});

export const GroupCreate = z.object({
  name: z.string().min(1).max(50),
});

export const GroupJoin = z.object({
  joinCode: z.string().regex(/^[A-Z2-7]{8,16}$/, 'joinCode: 8-16 base32 characters'),
});

export const FriendRequest = z.object({
  username: z.string().min(1),
});

export type RegisterRequest = z.infer<typeof RegisterRequest>;
export type LoginRequest = z.infer<typeof LoginRequest>;
export type DisplayNamePatch = z.infer<typeof DisplayNamePatch>;
export type DailySummaryRequest = z.infer<typeof DailySummaryRequest>;
export type GroupCreate = z.infer<typeof GroupCreate>;
export type GroupJoin = z.infer<typeof GroupJoin>;
export type FriendRequest = z.infer<typeof FriendRequest>;
