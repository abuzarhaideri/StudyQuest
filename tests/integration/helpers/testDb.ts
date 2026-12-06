/**
 * Test-only helpers: fresh private databases over fake-indexeddb
 * (Requirement 16.2) with unique names per instance.
 */

import { IDBKeyRange, indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import type { DexieOptions } from 'dexie';
import { StudyQuestDatabase } from '../../../apps/web/src/lib/db/db';

let counter = 0;

/** Shared options pointing Dexie at fake-indexeddb. */
export const fakeOptions: DexieOptions = {
  indexedDB: fakeIndexedDB as never,
  IDBKeyRange: IDBKeyRange as never,
};

/** A new, uniquely-named database backed by fake-indexeddb. */
export function createTestDb(): StudyQuestDatabase {
  const name = `StudyQuest-test-${process.pid}-${Date.now()}-${++counter}`;
  return new StudyQuestDatabase(name, fakeOptions);
}

/** Opens and returns a database by an existing name (reopen scenario). */
export function reopenDb(name: string): StudyQuestDatabase {
  return new StudyQuestDatabase(name, fakeOptions);
}
