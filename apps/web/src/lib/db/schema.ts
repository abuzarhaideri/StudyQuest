/**
 * IndexedDB (Dexie) record types and version-1 store definitions.
 *
 * Every table here is PRIVATE: records never leave the device
 * (Requirements 14.1, 14.3; design §3.1). The sync queue is the only
 * cloud-bound table and stores {dayLocal, tz, minutes} plus delivery
 * bookkeeping — never full sessions (Requirement 8.6).
 */

import type { TimerPreset } from '@studyquest/shared';

/** The four independent topic checkpoints (Requirements 4.4, 4.5). */
export interface Checkpoints {
  earlyBird: boolean;
  intermediate: boolean;
  revisionDone: boolean;
  pro: boolean;
}

export const EMPTY_CHECKPOINTS: Checkpoints = {
  earlyBird: false,
  intermediate: false,
  revisionDone: false,
  pro: false,
};

export type CheckpointKey = keyof Checkpoints;

export const CHECKPOINT_KEYS: readonly CheckpointKey[] = [
  'earlyBird',
  'intermediate',
  'revisionDone',
  'pro',
];

/** subjects — private (4.1). */
export interface Subject {
  id: string;
  name: string;
  color: string | null; // hex or null
  createdAt: string; // ISO-8601 UTC
}

/** topics — private child of subject (4.4). */
export interface Topic {
  id: string;
  subjectId: string;
  name: string;
  note: string | null;
  checkpoints: Checkpoints;
  createdAt: string;
}

/** How a study session came to exist. */
export type SessionSource = 'timer' | 'manual';

/**
 * study sessions — the only source of study time (3.1).
 * `tz` and `dayLocal` are derived once at insert and stored immutably
 * (Day Identity Policy; Requirements 3.3, 3.11, 3.12).
 */
export interface StudySession {
  id: string;
  startedAtUtc: string; // ISO-8601 UTC instant
  durationMin: number; // > 0
  subjectId: string | null;
  topicId: string | null;
  /** Frozen names so detached history stays readable (4.3, 4.10). */
  subjectNameSnapshot: string | null;
  topicNameSnapshot: string | null;
  tz: string; // IANA identifier active at session start; IMMUTABLE
  dayLocal: string; // 'YYYY-MM-DD' derived from startedAtUtc + tz; IMMUTABLE
  source: SessionSource;
  /** Absent on records written before notes existed: read as `note ?? null`. */
  note?: string | null;
  createdAt: string;
}

/** Input accepted by the session repository on creation. */
export interface SessionInput {
  startedAtUtc: string;
  durationMin: number;
  subjectId?: string | null;
  topicId?: string | null;
  /** IANA tz active at start; defaults to the runtime timezone. */
  tz?: string | null;
  source: SessionSource;
  note?: string | null;
}

/** exams — private (6.1, 6.6). */
export interface Exam {
  id: string;
  title: string;
  subjectId: string | null;
  subjectNameSnapshot: string | null;
  examDateLocal: string; // 'YYYY-MM-DD', future at creation
  note: string | null;
  createdAt: string;
}

export type ThemePreference = 'light' | 'dark' | 'system';

/** preferences — private singleton (11.1, 11.3, 11.6). */
export interface Preferences {
  id: 'prefs';
  theme: ThemePreference;
  defaultTimerMin: TimerPreset;
  timezoneOverride: string | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  id: 'prefs',
  theme: 'system',
  defaultTimerMin: 30,
  timezoneOverride: null,
};

/** focus timer state — private singleton (design §3.1; Requirement 5.1). */
export interface TimerState {
  id: 'active';
  presetMin: TimerPreset;
  startedAtUtc: string;
  pausedAtUtc: string | null;
  targetEndUtc: string;
  subjectId: string | null;
  topicId: string | null;
  completedSessionId: string | null;
  updatedAt: string;
}

/**
 * sync queue — the ONLY cloud-bound table (8.6, 15.4). Entries carry
 * the day key, the IANA timezone recorded for that day and the
 * de-overlapped day total. No session, subject or note fields exist.
 */
export type SyncStatus = 'pending' | 'synced';

export interface SyncQueueRecord {
  id: string; // == dayLocal
  dayLocal: string;
  tz: string;
  minutes: number; // 0..1440
  /** 'pending' whenever {tz, minutes} differ from what was last delivered. */
  status: SyncStatus;
  /** Last successful delivery; kept when a later correction makes the day pending again. */
  syncedAt: string | null;
  /** Account that `status: 'synced'` refers to. Local bookkeeping, never sent. */
  syncedAccountId?: string;
  attempts: number;
}

/** Dexie store definitions for schema version 1 (design §3.1). */
export const SCHEMA_V1 = {
  subjects: 'id, &name, createdAt',
  topics: 'id, subjectId, &[subjectId+name]',
  sessions:
    'id, dayLocal, startedAtUtc, subjectId, topicId, [dayLocal+subjectId], source',
  exams: 'id, examDateLocal, subjectId',
  preferences: 'id',
  timerState: 'id',
  syncQueue: 'id, status',
} as const;

export type TableName = keyof typeof SCHEMA_V1;

export const DB_NAME = 'StudyQuest';
