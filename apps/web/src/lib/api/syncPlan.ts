/**
 * Which daily summary to send next, and when. The API accepts 20 submissions per
 * account and UTC day (8.10), counting repeated ones too.
 */
import {
  dayStartUtcMs,
  localDayOf,
  MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY,
  type DailySummary,
} from '@studyquest/shared';
import type { SubmissionUsage } from './submissionLog';

const DAY_MS = 86_400_000;

/** Leaves at least 8 of the 20 for the day in progress, whose total keeps changing. */
export const MAX_OLDER_DAYS_PER_UTC_DAY = 12;
/** From this many left, updates of the current day are spread out. */
const PACED_FROM_REMAINING = 8;
const MAX_CURRENT_DAY_GAP_MS = 30 * 60_000;

export type SyncPlan =
  | { send: DailySummary }
  /** Nothing may be sent before `nextAt`; null when nothing is pending. */
  | { send: null; nextAt: number | null };

export function nextUtcMidnight(nowMs: number): number {
  return nowMs - (nowMs % DAY_MS) + DAY_MS;
}

/** False for a day that is over in the timezone it was recorded in. */
export function isCurrentDay({ day, tz }: DailySummary, nowMs: number): boolean {
  return day >= localDayOf(nowMs, tz);
}

/** Takes the first of `pending` (ordered by priority) that may be sent now. */
export function planNext(
  pending: readonly DailySummary[],
  usage: SubmissionUsage,
  nowMs: number,
): SyncPlan {
  let nextAt: number | null = null;
  for (const summary of pending) {
    const allowedAt = earliestTime(summary, usage, nowMs);
    if (allowedAt <= nowMs) return { send: summary };
    nextAt = Math.min(nextAt ?? Infinity, allowedAt);
  }
  return { send: null, nextAt };
}

function earliestTime(
  summary: DailySummary,
  { older, current, lastCurrentAt }: SubmissionUsage,
  nowMs: number,
): number {
  const midnight = nextUtcMidnight(nowMs);
  // The API refuses days that have not begun, which a wrong clock can produce.
  if (summary.day > localDayOf(nowMs, summary.tz)) {
    return dayStartUtcMs(summary.day, summary.tz);
  }
  const remaining = MAX_SUMMARY_SUBMISSIONS_PER_UTC_DAY - older - current;
  if (remaining <= 0) return midnight;
  if (!isCurrentDay(summary, nowMs)) {
    return older < MAX_OLDER_DAYS_PER_UTC_DAY ? nowMs : midnight;
  }
  if (lastCurrentAt === null || remaining > PACED_FROM_REMAINING) return nowMs;
  const gap = Math.min(MAX_CURRENT_DAY_GAP_MS, (midnight - nowMs) / remaining);
  return lastCurrentAt + gap;
}
