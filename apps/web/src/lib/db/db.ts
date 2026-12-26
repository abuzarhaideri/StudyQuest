/**
 * Dexie database initialization (Requirement 3.1, 4.1, 4.4, 14.1).
 *
 * All tables are private device-local stores (privacy boundary).
 * The factory accepts an injected IndexedDB implementation so tests
 * can run against `fake-indexeddb`; in the browser the module-level
 * `db` singleton uses the native implementation.
 */

import { Dexie, type DexieOptions, type Table } from 'dexie';
import {
  DB_NAME,
  SCHEMA_V1,
  type Exam,
  type Preferences,
  type StudySession,
  type Subject,
  type SyncQueueRecord,
  type TimerState,
  type Topic,
} from './schema';
import type { TimerRun } from './timerState';

export class StudyQuestDatabase extends Dexie {
  subjects!: Table<Subject, string>;
  topics!: Table<Topic, string>;
  sessions!: Table<StudySession, string>;
  exams!: Table<Exam, string>;
  preferences!: Table<Preferences, string>;
  timerState!: Table<TimerRun, string>;
  syncQueue!: Table<SyncQueueRecord, string>;

  constructor(name: string = DB_NAME, options?: DexieOptions) {
    // Without Dexie's query cache a repeated query always reads what is really stored.
    super(name, { cache: 'disabled', ...options });

    this.version(1).stores(SCHEMA_V1);
  }
}

/**
 * Opens (and, when absent, creates/upgrades) the private database.
 * Returns the open instance; rejects on IndexedDB failure (15.5) —
 * errors are never swallowed.
 */
export async function openDatabase(db: StudyQuestDatabase): Promise<StudyQuestDatabase> {
  await db.open();
  return db;
}

let singleton: StudyQuestDatabase | null = null;

/**
 * The production singleton (browser). Lazily constructed so that
 * importing this module on a server (SSR) or in Node never triggers
 * an IndexedDB open attempt.
 */
export function getDb(): StudyQuestDatabase {
  if (!singleton) singleton = new StudyQuestDatabase();
  return singleton;
}

export { SCHEMA_V1, DB_NAME };
export type {
  Exam,
  Preferences,
  StudySession,
  Subject,
  SyncQueueRecord,
  TimerState,
  Topic,
};
