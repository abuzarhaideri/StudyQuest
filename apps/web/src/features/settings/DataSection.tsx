'use client';

import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { exportStudyData } from '@/features/analytics/exportStudyData';
import { getDb } from '@/lib/db';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { BusyButton } from '@/components/ui/BusyButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import { buttonClass } from '@/components/ui/buttonStyles';
import {
  countLocalData,
  deleteEverythingLocal,
  deleteLocalData,
  type DeletionChoice,
} from './deleteLocalData';
import { SettingsError, SettingsSection } from './SettingsSection';
import { RestoreSection } from './RestoreSection';
import { downloadBackup } from './storage/downloadBackup';
import { listed, plural } from './wording';

const NOTHING: DeletionChoice = { sessions: false, subjects: false, exams: false };

const loadCounts = () => countLocalData(getDb());

export function DataSection() {
  return (
    <>
      <ExportSection />
      <RestoreSection />
      <DeleteSection />
    </>
  );
}

function ExportSection() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setDone(null);
    setError(null);
    try {
      setDone(await task());
    } catch {
      setError('Your data could not be read, so nothing was downloaded. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    await exportStudyData();
    return 'Your export has been downloaded.';
  }

  async function backUp() {
    const { recordCount, unreadableTables } = await downloadBackup();
    if (unreadableTables.length > 0) throw new Error('Incomplete backup');
    return recordCount > 0
      ? 'Your backup has been downloaded.'
      : 'There is nothing to back up yet.';
  }

  return (
    <SettingsSection
      id="export"
      title="Export your data"
      description="The CSV file has your sessions, daily totals and exams, for any spreadsheet app. The full backup is a JSON file that also has topics, notes and checkpoints. Only the full backup can be restored later, here or on another device. Both files are created on this device."
    >
      <div className="flex flex-wrap gap-2">
        <BusyButton variant="secondary" busy={busy} onClick={() => void run(exportCsv)}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Export data (CSV)
        </BusyButton>
        <BusyButton variant="secondary" busy={busy} onClick={() => void run(backUp)}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Full backup (JSON)
        </BusyButton>
      </div>
      <div className={done ? 'mt-3' : ''}>
        <Notice message={done} />
      </div>
      <SettingsError message={error} />
    </SettingsSection>
  );
}

function DeleteSection() {
  // The counts only inform; deleting works without them.
  const { data: counts } = useLocalQuery(loadCounts, 'The counts could not be loaded.');
  const [choice, setChoice] = useState<DeletionChoice>(NOTHING);
  const [everything, setEverything] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rows = [
    {
      key: 'sessions',
      label: 'Study sessions',
      detail: counts && plural(counts.sessions, 'session'),
      hint: 'Also clears your local streak and XP.',
    },
    {
      key: 'subjects',
      label: 'Subjects and topics',
      detail:
        counts &&
        `${plural(counts.subjects, 'subject')}, ${plural(counts.topics, 'topic')}`,
      hint: 'Past sessions stay and keep the subject and topic names.',
    },
    {
      key: 'exams',
      label: 'Exams',
      detail: counts && plural(counts.exams, 'exam'),
      hint: null,
    },
  ] as const;

  const selected = rows.filter((row) => choice[row.key]);
  const nothingSelected = !everything && selected.length === 0;
  const summary = everything
    ? 'all study data and settings'
    : listed(selected.map((row) => row.label.toLowerCase()));

  async function deleteSelected() {
    setError(null);
    try {
      if (everything) await deleteEverythingLocal(getDb());
      else await deleteLocalData(getDb(), choice);
      setResult(`Deleted ${summary} from this device.`);
      setChoice(NOTHING);
      setEverything(false);
    } catch {
      setError('Nothing was deleted because of a storage problem. Try again.');
    }
    setConfirming(false);
  }

  const checkboxClass =
    'mt-0.5 h-5 w-5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card';

  return (
    <SettingsSection
      id="delete"
      title="Delete data from this device"
      description="This does not change your online account, and scores already on leaderboards stay. If you later record study time for a day you deleted, that day's score is replaced by the new total."
    >
      <fieldset>
        <legend className="text-sm font-medium text-foreground">
          What do you want to delete?
        </legend>
        <div className="mt-2 divide-y divide-border">
          {rows.map(({ key, label, detail, hint }) => (
            <div key={key} className="flex items-start gap-3 py-3">
              <input
                type="checkbox"
                id={`delete-${key}`}
                aria-describedby={`delete-${key}-detail`}
                checked={everything || choice[key]}
                disabled={everything}
                onChange={(event) =>
                  setChoice({ ...choice, [key]: event.target.checked })
                }
                className={checkboxClass}
              />
              <div className="min-w-0 text-sm">
                <label htmlFor={`delete-${key}`} className="font-medium text-foreground">
                  {label}
                </label>
                <p id={`delete-${key}-detail`} className="text-muted-foreground">
                  {[detail, hint].filter(Boolean).join('. ')}
                </p>
              </div>
            </div>
          ))}
          <div className="flex items-start gap-3 py-3">
            <input
              type="checkbox"
              id="delete-everything"
              aria-describedby="delete-everything-detail"
              checked={everything}
              onChange={(event) => setEverything(event.target.checked)}
              className={checkboxClass}
            />
            <div className="min-w-0 text-sm">
              <label htmlFor="delete-everything" className="font-medium text-foreground">
                Everything
              </label>
              <p id="delete-everything-detail" className="text-muted-foreground">
                All of the above, plus your settings and any running timer.
              </p>
            </div>
          </div>
        </div>
      </fieldset>

      <button
        type="button"
        onClick={() => {
          setResult(null);
          setConfirming(true);
        }}
        disabled={nothingSelected}
        className={`${buttonClass('warning')} mt-3`}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
        Delete selected data
      </button>
      <div className={result ? 'mt-3' : ''}>
        <Notice message={result} />
      </div>
      <SettingsError message={error} />

      <ConfirmDialog
        open={confirming}
        title={`Delete ${summary}?`}
        message="This permanently deletes the data from this device and cannot be undone. Download a full backup first if you may need it later."
        confirmLabel="Delete permanently"
        onConfirm={deleteSelected}
        onCancel={() => setConfirming(false)}
        dangerous
      />
    </SettingsSection>
  );
}
