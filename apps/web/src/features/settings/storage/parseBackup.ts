/**
 * Reads the file written by downloadBackup.ts. The file may be old, edited by hand or
 * saved from a damaged database, so every record is checked on its own: good ones are
 * kept, bad ones counted.
 */
import { z } from 'zod';
import { TIMER_PRESETS, addDays, isValidTimezone } from '@studyquest/shared';
import {
  EARLIEST_DAY,
  isValidDayKey,
  localDayOf,
  runtimeTimezone,
} from '../../../lib/db/dayKey';
import { RepositoryError } from '../../../lib/db/errors';
import type {
  Exam,
  Preferences,
  StudySession,
  Subject,
  SyncQueueRecord,
  Topic,
} from '../../../lib/db/schema';
import { normalizeNote } from '../../../lib/db/sessions';
import { HEX_COLOR } from '../../../lib/db/subjects';

/** Raised when an older app could no longer read the file correctly. */
export const BACKUP_VERSION = 1;

/** Decades of daily study stay far below this; it keeps a wrong file from freezing the tab. */
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface Backup {
  /** Local day on which the file was saved, or null if the file does not say. */
  savedDay: string | null;
  subjects: Subject[];
  topics: Topic[];
  sessions: StudySession[];
  exams: Exam[];
  preferences: Preferences | null;
  syncQueue: SyncQueueRecord[];
  /** Subjects, topics, sessions and exams that were left out because they are damaged. */
  damaged: number;
}

const id = z.string().min(1).max(200);
const name = z.string().trim().min(1);
const nameSnapshot = z.string().nullable().default(null);
const note = z.string().nullish().transform(normalizeNote);
// Stored in one form, because times are compared as text.
const instant = z.iso.datetime().transform((value) => new Date(value).toISOString());
const timezone = z.string().refine(isValidTimezone);
const day = z.string().refine(isValidDayKey);

const SubjectRecord: z.ZodType<Subject> = z.object({
  id,
  name,
  color: z.string().regex(HEX_COLOR).nullable().catch(null),
  createdAt: instant,
});

const TopicRecord: z.ZodType<Topic> = z.object({
  id,
  subjectId: id,
  name,
  note,
  checkpoints: z.object({
    earlyBird: z.boolean(),
    intermediate: z.boolean(),
    revisionDone: z.boolean(),
    pro: z.boolean(),
  }),
  createdAt: instant,
});

const SessionRecord: z.ZodType<StudySession> = z.object({
  id,
  startedAtUtc: instant,
  durationMin: z.number().positive(),
  subjectId: id.nullable(),
  topicId: id.nullable(),
  subjectNameSnapshot: nameSnapshot,
  topicNameSnapshot: nameSnapshot,
  tz: timezone,
  dayLocal: day,
  source: z.enum(['timer', 'manual']),
  note,
  createdAt: instant,
});

const DAY_MS = 86_400_000;
/**
 * The app records at most about 25 hours: until the same time the next day, across a
 * clock change. A damaged length would otherwise fill years of days with study time.
 */
const MAX_SESSION_MS = 2 * DAY_MS;

function isPlausible(session: StudySession, nowMs: number): boolean {
  const { startedAtUtc, durationMin, tz, dayLocal } = session;
  if (durationMin * 60_000 > MAX_SESSION_MS) return false;
  // A day of slack, because the clock of the other device may have been ahead.
  if (Date.parse(startedAtUtc) + durationMin * 60_000 > nowMs + DAY_MS) return false;
  // The stored day stays as it is. Devices with different timezone rules can disagree
  // about it, but never by more than one day.
  const derived = localDayOf(startedAtUtc, tz);
  return (
    dayLocal >= EARLIEST_DAY &&
    dayLocal >= addDays(derived, -1) &&
    dayLocal <= addDays(derived, 1)
  );
}

const ExamRecord: z.ZodType<Exam> = z.object({
  id,
  title: name,
  subjectId: id.nullable(),
  subjectNameSnapshot: nameSnapshot,
  examDateLocal: day,
  note,
  createdAt: instant,
});

const PreferencesRecord: z.ZodType<Preferences> = z.object({
  id: z.literal('prefs'),
  theme: z.enum(['light', 'dark', 'system']),
  defaultTimerMin: z.literal(TIMER_PRESETS),
  timezoneOverride: timezone.nullable(),
});

const SyncRecord: z.ZodType<SyncQueueRecord> = z
  .object({
    id: day,
    dayLocal: day,
    tz: timezone,
    minutes: z.number().int().min(0).max(1440),
    status: z.enum(['pending', 'synced']),
    syncedAt: instant.nullable(),
    syncedAccountId: id.optional(),
    attempts: z.number().int().min(0),
  })
  .refine((record) => record.id === record.dayLocal);

const table = z.array(z.unknown()).default([]);
const BackupFile = z.object({
  app: z.literal('StudyQuest'),
  // Files from before the version was written have the same format as version 1.
  version: z.number().int().positive().default(1),
  savedAt: instant.nullable().catch(null),
  tables: z.object({
    subjects: table,
    topics: table,
    sessions: table,
    exams: table,
    preferences: table,
    syncQueue: table,
  }),
});

function readable<T>(schema: z.ZodType<T>, records: unknown[]): T[] {
  return records.flatMap((record) => {
    const { success, data } = schema.safeParse(record);
    return success ? [data] : [];
  });
}

/** Throws a RepositoryError with a message for the user if this is not a usable backup. */
export function parseBackup(text: string, nowMs: number): Backup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  const file = BackupFile.safeParse(json);
  if (!file.success) {
    throw new RepositoryError(
      'This file is not a StudyQuest backup. Choose the JSON file that "Full backup" saved.',
      'VALIDATION',
    );
  }
  const { version, savedAt, tables } = file.data;
  if (version > BACKUP_VERSION) {
    throw new RepositoryError(
      'This backup was made by a newer version of StudyQuest. Reload this page to update, then try again.',
      'VALIDATION',
    );
  }

  const subjects = readable(SubjectRecord, tables.subjects);
  const topics = readable(TopicRecord, tables.topics);
  const sessions = readable(SessionRecord, tables.sessions).filter((session) =>
    isPlausible(session, nowMs),
  );
  const exams = readable(ExamRecord, tables.exams);
  const kept = subjects.length + topics.length + sessions.length + exams.length;
  const total =
    tables.subjects.length +
    tables.topics.length +
    tables.sessions.length +
    tables.exams.length;
  return {
    savedDay: savedAt && localDayOf(savedAt, runtimeTimezone()),
    subjects,
    topics,
    sessions,
    exams,
    preferences: readable(PreferencesRecord, tables.preferences)[0] ?? null,
    syncQueue: readable(SyncRecord, tables.syncQueue),
    damaged: total - kept,
  };
}
