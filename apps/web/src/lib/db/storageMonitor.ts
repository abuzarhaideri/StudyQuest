/**
 * Detects IndexedDB failures the user must act on (Requirement 15.5) and reads
 * out whatever is still readable when the database is damaged.
 */

import type { DBCore } from 'dexie';
import type { StudyQuestDatabase } from './db';

export type StorageIssue = 'quota' | 'corrupt' | 'blocked' | 'unavailable';

const ISSUE_BY_ERROR_NAME: Record<string, StorageIssue> = {
  QuotaExceededError: 'quota',
  // Chrome and Safari report a damaged backing store as UnknownError.
  UnknownError: 'corrupt',
  NotFoundError: 'corrupt',
  VersionError: 'corrupt',
  UpgradeError: 'corrupt',
  SchemaError: 'corrupt',
  MissingAPIError: 'unavailable',
  SecurityError: 'unavailable',
  // Firefox rejects open() this way when storage is disabled.
  InvalidStateError: 'unavailable',
};

/**
 * Maps an error to a storage issue, or null when it is an ordinary failure.
 * Dexie wraps causes: a failed open surfaces on later calls as
 * DatabaseClosedError.inner, and a quota abort as AbortError.inner.
 */
export function classifyStorageError(error: unknown): StorageIssue | null {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && typeof current === 'object' && current; depth++) {
    const { name, inner } = current as { name?: unknown; inner?: unknown };
    if (typeof name === 'string' && Object.hasOwn(ISSUE_BY_ERROR_NAME, name)) {
      return ISSUE_BY_ERROR_NAME[name];
    }
    current = inner;
  }
  return null;
}

type Listener = (issue: StorageIssue) => void;
const watchers = new WeakMap<StudyQuestDatabase, Set<Listener>>();

function install(db: StudyQuestDatabase): Set<Listener> {
  const listeners = new Set<Listener>();
  const report = (error: unknown) => {
    const issue = classifyStorageError(error);
    if (issue === 'quota' || issue === 'corrupt') {
      listeners.forEach((listener) => listener(issue));
    }
  };

  db.use({
    stack: 'dbcore',
    name: 'storageMonitor',
    create: (core: DBCore) => ({
      ...core,
      transaction(...args: Parameters<DBCore['transaction']>) {
        const transaction = core.transaction(...args);
        // Running out of space usually shows only at commit time, as an abort.
        if (transaction instanceof EventTarget) {
          transaction.addEventListener('abort', () => {
            if ('error' in transaction) report(transaction.error);
          });
        }
        return transaction;
      },
      table(name: string) {
        const table = core.table(name);
        return {
          ...table,
          // Promise chaining, not await: this runs inside Dexie's transaction zone.
          mutate: (request: Parameters<typeof table.mutate>[0]) =>
            table.mutate(request).then(
              (result) => {
                Object.values(result.failures).forEach(report);
                return result;
              },
              (error: unknown) => {
                report(error);
                throw error;
              },
            ),
        };
      },
    }),
  });
  db.on('blocked', () => listeners.forEach((listener) => listener('blocked')));
  return listeners;
}

/**
 * Reports failed writes and blocked upgrades. Dexie applies middleware when the
 * database opens, so call this before anything reads or writes.
 */
export function watchStorage(db: StudyQuestDatabase, listener: Listener): () => void {
  let listeners = watchers.get(db);
  if (!listeners) {
    listeners = install(db);
    watchers.set(db, listeners);
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export interface SalvageResult {
  tables: Record<string, unknown[]>;
  recordCount: number;
  unreadableTables: string[];
}

/** Reads each table on its own, so one damaged table does not hide the others. */
export async function salvageRecords(db: StudyQuestDatabase): Promise<SalvageResult> {
  const result: SalvageResult = { tables: {}, recordCount: 0, unreadableTables: [] };
  // After a failed open Dexie rejects every read until it is opened again. If that
  // fails too, each table below ends up as unreadable.
  if (!db.isOpen()) await reopenDatabase(db).catch(() => undefined);
  for (const table of db.tables) {
    try {
      const records: unknown[] = await table.toArray();
      result.tables[table.name] = records;
      result.recordCount += records.length;
    } catch {
      result.unreadableTables.push(table.name);
    }
  }
  return result;
}

/** Closes and opens again; Dexie remembers a failed open until told otherwise. */
export async function reopenDatabase(db: StudyQuestDatabase): Promise<void> {
  db.close({ disableAutoOpen: false });
  await db.open();
}

/** Erases the whole local database and creates an empty one. */
export async function resetDatabase(db: StudyQuestDatabase): Promise<void> {
  await db.delete();
  await db.open();
}
