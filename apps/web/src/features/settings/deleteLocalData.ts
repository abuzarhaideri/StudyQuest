import { deleteSubjectWithSnapshots, type StudyQuestDatabase } from '../../lib/db';

/** What the user chose to delete from this device. */
export interface DeletionChoice {
  sessions: boolean;
  subjects: boolean;
  exams: boolean;
}

export interface LocalDataCounts {
  sessions: number;
  subjects: number;
  topics: number;
  exams: number;
}

export async function countLocalData(db: StudyQuestDatabase): Promise<LocalDataCounts> {
  const [sessions, subjects, topics, exams] = await Promise.all([
    db.sessions.count(),
    db.subjects.count(),
    db.topics.count(),
    db.exams.count(),
  ]);
  return { sessions, subjects, topics, exams };
}

/**
 * Deletes the chosen records in one transaction, on this device only (11.4).
 *
 * The sync queue goes with the sessions. Kept, its already-synced days would be
 * recomputed as 0 minutes and the next sync would wipe the account's scores.
 */
export async function deleteLocalData(
  db: StudyQuestDatabase,
  choice: DeletionChoice,
): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    if (choice.sessions) {
      await db.sessions.clear();
      await db.syncQueue.clear();
    }
    if (choice.exams) await db.exams.clear();
    if (choice.subjects) {
      // Sessions and exams that remain keep the names (4.3).
      const ids = await db.subjects.toCollection().primaryKeys();
      for (const id of ids) await deleteSubjectWithSnapshots(db, id);
      await db.topics.clear();
    }
  });
}

/** Deletes every local record, including settings and a running timer. */
export async function deleteEverythingLocal(db: StudyQuestDatabase): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) await table.clear();
  });
}
