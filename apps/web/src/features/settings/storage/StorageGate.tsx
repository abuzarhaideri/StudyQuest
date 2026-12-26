'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { getDb, getPreferences, openDatabase } from '@/lib/db';
import {
  classifyStorageError,
  reopenDatabase,
  watchStorage,
  type StorageIssue,
} from '@/lib/db/storageMonitor';
import { buttonClass } from '@/components/ui/buttonStyles';
import { RecoveryScreen } from './RecoveryScreen';

/** An open that has neither finished nor failed by then is treated as blocked. */
const OPEN_TIMEOUT_MS = 8000;

/**
 * Replaces the page with a recovery screen when local storage cannot be used, and
 * shows a notice when a write fails because the device is full (15.5).
 */
export function StorageGate({ children }: { children: React.ReactNode }) {
  const [failure, setFailure] = useState<StorageIssue | null>(null);
  const [full, setFull] = useState(false);

  // During render, so it is in place before any view's effect opens the database.
  const [watch] = useState(() => {
    if (typeof window === 'undefined') return null;
    const target: { report: (issue: StorageIssue) => void } = {
      report: () => undefined,
    };
    watchStorage(getDb(), (issue) => target.report(issue));
    return target;
  });

  useEffect(() => {
    if (!watch) return;
    watch.report = (issue) => {
      if (issue === 'quota') setFull(true);
      else setFailure(issue);
    };

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) setFailure('blocked');
    }, OPEN_TIMEOUT_MS);
    const db = getDb();
    openDatabase(db)
      .then(() => getPreferences(db))
      .then(
        // Clears a "blocked" screen once the other tab lets go.
        () => setFailure(null),
        (error: unknown) => setFailure(classifyStorageError(error) ?? 'corrupt'),
      )
      .finally(() => {
        settled = true;
        clearTimeout(timer);
      });

    return () => {
      settled = true;
      clearTimeout(timer);
      watch.report = () => undefined;
    };
  }, [watch]);

  const retry = useCallback(async () => {
    const db = getDb();
    try {
      await reopenDatabase(db);
      await getPreferences(db);
      setFailure(null);
      return true;
    } catch (error) {
      setFailure(classifyStorageError(error) ?? 'corrupt');
      return false;
    }
  }, []);

  if (failure) {
    return (
      <RecoveryScreen
        issue={failure}
        onRetry={retry}
        onRecovered={() => setFailure(null)}
      />
    );
  }

  return (
    <>
      {full && (
        <div
          role="alert"
          className="mb-6 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-foreground"
        >
          <p className="font-semibold">
            Your last change was not saved: storage is full.
          </p>
          <p className="mt-1">
            Everything saved earlier is intact. Free up space on this device, or export a
            copy of your data and delete what you no longer need, then try again.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link
              href="/settings"
              onClick={() => setFull(false)}
              className={buttonClass('primary')}
            >
              Export or delete data
            </Link>
            <button
              type="button"
              onClick={() => setFull(false)}
              className={buttonClass('secondary')}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      {children}
    </>
  );
}
