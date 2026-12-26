'use client';

import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { getDb } from '@/lib/db';
import { userMessage } from '@/lib/db/errors';
import { formatDay } from '@/lib/calculations/format';
import { BusyButton } from '@/components/ui/BusyButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import { SettingsError, SettingsSection } from './SettingsSection';
import { MAX_BACKUP_BYTES, parseBackup, type Backup } from './storage/parseBackup';
import { restoreBackup, type RestoreResult } from './storage/restoreBackup';
import { listedCounts, plural } from './wording';

function contentsOf(backup: Backup): string {
  return listedCounts({
    subjects: backup.subjects.length,
    topics: backup.topics.length,
    sessions: backup.sessions.length,
    exams: backup.exams.length,
  });
}

function describeResult(result: RestoreResult): string {
  const added = listedCounts(result);
  return [
    added ? `Restored ${added}.` : 'Nothing was added.',
    result.alreadyHere > 0 &&
      `${plural(result.alreadyHere, 'record')} ${result.alreadyHere === 1 ? 'was' : 'were'} already on this device.`,
    result.leftOut > 0 &&
      `${plural(result.leftOut, 'topic')} could not be restored, because the backup does not have the subject.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function RestoreSection() {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function read(file: File) {
    setReading(true);
    setResult(null);
    setError(null);
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        setError('This file is too large to be a StudyQuest backup.');
        return;
      }
      const parsed = parseBackup(await file.text(), Date.now());
      if (contentsOf(parsed)) setBackup(parsed);
      else setError('This backup has no records that can be restored.');
    } catch (err) {
      setError(userMessage(err, 'The file could not be read.'));
    } finally {
      setReading(false);
    }
  }

  async function restore() {
    if (!backup) return;
    try {
      setResult(describeResult(await restoreBackup(getDb(), backup)));
    } catch (err) {
      setError(userMessage(err, 'Nothing was restored.'));
    }
    setBackup(null);
  }

  return (
    <SettingsSection
      id="restore"
      title="Restore from a backup"
      description="Adds the records of a full backup (JSON) to this device. Records you already have here stay as they are. To go back to exactly what the backup has, delete your data first. The file is read on this device and not uploaded."
    >
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        className="hidden"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          // Choosing the same file again must count as a change.
          event.target.value = '';
          if (file) void read(file);
        }}
      />
      <BusyButton
        variant="secondary"
        busy={reading}
        onClick={() => input.current?.click()}
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        Choose a backup file
      </BusyButton>
      <div className={result ? 'mt-3' : ''}>
        <Notice message={result} />
      </div>
      <SettingsError message={error} />

      <ConfirmDialog
        open={backup !== null}
        title="Restore this backup?"
        message={
          backup && (
            <>
              <p>
                {backup.savedDay
                  ? `Saved on ${formatDay(backup.savedDay)}, with `
                  : 'It has '}
                {contentsOf(backup)}. Only what is missing on this device is added.
              </p>
              {backup.damaged > 0 && (
                <p className="mt-2">
                  {plural(backup.damaged, 'damaged record')} will be left out.
                </p>
              )}
              <p className="mt-2">
                If you are signed in, your online score follows the study time on this
                device. An old backup can therefore lower the score of a day you studied
                more on later.
              </p>
            </>
          )
        }
        confirmLabel="Restore"
        onConfirm={restore}
        onCancel={() => setBackup(null)}
      />
    </SettingsSection>
  );
}
