'use client';

import { useState } from 'react';
import { DatabaseZap, Download, RefreshCw } from 'lucide-react';
import { getDb } from '@/lib/db';
import { resetDatabase, type StorageIssue } from '@/lib/db/storageMonitor';
import { CARD } from '@/components/ui/Card';
import { BusyButton } from '@/components/ui/BusyButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonClass } from '@/components/ui/buttonStyles';
import { downloadBackup } from './downloadBackup';

const GUIDANCE: Record<StorageIssue, { title: string; steps: string[] }> = {
  blocked: {
    title: 'StudyQuest is waiting for another tab',
    steps: [
      'Close every other StudyQuest tab or window, then try again.',
      'If that does not help, restart your browser.',
    ],
  },
  unavailable: {
    title: 'This browser is not letting StudyQuest store data',
    steps: [
      'Leave private or incognito mode, if you are using it.',
      'Allow cookies and site data for this site in your browser settings.',
      'Then try again. Nothing has been deleted.',
    ],
  },
  quota: {
    title: 'This device has no space left for StudyQuest',
    steps: ['Free up some space on this device, then try again.'],
  },
  corrupt: {
    title: 'StudyQuest cannot read its data on this device',
    steps: [
      'Check that this device has free space, restart your browser, then try again. This often fixes it.',
      'If it keeps happening, save a backup of whatever can still be read.',
      'As a last step, reset local storage to start again with an empty app. You can then restore the backup in Settings.',
    ],
  },
};

interface RecoveryScreenProps {
  issue: StorageIssue;
  /** Resolves to whether storage works again. */
  onRetry: () => Promise<boolean>;
  onRecovered: () => void;
}

export function RecoveryScreen({ issue, onRetry, onRecovered }: RecoveryScreenProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const { title, steps } = GUIDANCE[issue];
  const canReset = issue === 'corrupt' || issue === 'quota';

  async function retry() {
    setBusy(true);
    setMessage('');
    if (!(await onRetry())) {
      setBusy(false);
      setMessage('That did not work yet. The problem is still there.');
    }
  }

  async function backup() {
    setBusy(true);
    setMessage('');
    const { recordCount, unreadableTables } = await downloadBackup();
    setBusy(false);
    if (recordCount === 0) {
      setMessage('No records could be read, so no backup was saved.');
    } else if (unreadableTables.length > 0) {
      setMessage(
        `Backup saved with ${recordCount} records. Some data could not be read: ${unreadableTables.join(', ')}.`,
      );
    } else {
      setMessage(`Backup saved with all ${recordCount} records.`);
    }
  }

  async function reset() {
    try {
      await resetDatabase(getDb());
      onRecovered();
    } catch {
      setConfirmingReset(false);
      setMessage(
        'Storage could not be reset. Close other StudyQuest tabs and try again, or clear this site’s data in your browser settings.',
      );
    }
  }

  return (
    <section
      aria-labelledby="recovery-title"
      className={`mx-auto max-w-xl p-6 sm:p-8 ${CARD}`}
    >
      <DatabaseZap className="mb-4 h-10 w-10 text-danger" aria-hidden="true" />
      <div role="alert">
        <h1 id="recovery-title" className="text-lg font-semibold text-foreground">
          {title}
        </h1>
      </div>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>

      <div className="mt-6 flex flex-wrap gap-2">
        <BusyButton busy={busy} onClick={() => void retry()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </BusyButton>
        {canReset && (
          <>
            <BusyButton variant="secondary" busy={busy} onClick={() => void backup()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Save a backup
            </BusyButton>
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              disabled={busy}
              className={buttonClass('warning')}
            >
              Reset local storage
            </button>
          </>
        )}
      </div>
      <p role="status" className="mt-4 text-sm text-foreground empty:hidden">
        {message}
      </p>

      <ConfirmDialog
        open={confirmingReset}
        title="Erase everything stored on this device?"
        message="All sessions, subjects, topics, exams and settings on this device are permanently deleted. If you have not saved a backup, cancel and do that first. Your online account is not affected."
        confirmLabel="Erase and start again"
        onConfirm={reset}
        onCancel={() => setConfirmingReset(false)}
        dangerous
      />
    </section>
  );
}
