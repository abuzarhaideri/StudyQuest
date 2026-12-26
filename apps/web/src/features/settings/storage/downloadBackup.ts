import { getDb } from '@/lib/db';
import { BACKUP_VERSION } from './parseBackup';
import { salvageRecords, type SalvageResult } from '@/lib/db/storageMonitor';

/** Saves every readable record as a JSON file; downloads nothing if there is none. */
export async function downloadBackup(): Promise<SalvageResult> {
  const result = await salvageRecords(getDb());
  if (result.recordCount === 0) return result;

  const contents = {
    app: 'StudyQuest',
    version: BACKUP_VERSION,
    savedAt: new Date().toISOString(),
    unreadableTables: result.unreadableTables,
    tables: result.tables,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(contents, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `studyquest-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  // Safari reads the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return result;
}
