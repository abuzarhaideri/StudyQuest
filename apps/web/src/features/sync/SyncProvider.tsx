'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { cloudApi } from '@/lib/api';
import {
  EDIT_DEBOUNCE_MS,
  INITIAL_SYNC_STATE,
  SyncEngine,
  watchSessions,
  type SyncState,
} from '@/lib/api/sync';
import { createSubmissionLog } from '@/lib/api/submissionLog';
import { runExclusive } from '@/lib/api/syncLock';
import { getDb } from '@/lib/db';
import { useAuth } from '@/features/authentication/AuthProvider';

/** Shared by all accounts that sign in on this device. */
export const submissionLog = createSubmissionLog(() => window.localStorage);

interface SyncContextValue {
  /** Null while nobody is signed in. */
  sync: SyncState | null;
  retryNow: () => void;
}

const SyncContext = createContext<SyncContextValue | null>(null);

/** Keeps the signed-in account's daily totals up to date in the background (12.8). */
export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { state, store } = useAuth();
  const accountId = state.status === 'signed-in' ? state.account.id : null;
  const [sync, setSync] = useState<SyncState | null>(null);
  const engineRef = useRef<SyncEngine | null>(null);

  useEffect(() => {
    if (accountId === null) return;
    setSync(INITIAL_SYNC_STATE);
    const engine = new SyncEngine({
      db: getDb(),
      accountId,
      api: cloudApi,
      log: submissionLog,
      exclusive: runExclusive,
      isOnline: () => navigator.onLine,
      onState: setSync,
      onOtherAccount: (account) => store.accountSeen(account),
    });
    engineRef.current = engine;

    let delay = 0;
    const stopWatching = watchSessions(getDb(), () => {
      engine.request(delay);
      delay = EDIT_DEBOUNCE_MS;
    });
    const onOnline = () => engine.retryNow();
    // Showing the tab makes up for timers that slept; hiding it sends the last edits.
    const onVisibilityChange = () => engine.request();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      engine.stop();
      engineRef.current = null;
      stopWatching();
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      setSync(null);
    };
  }, [accountId, store]);

  const value = useMemo(
    () => ({ sync, retryNow: () => engineRef.current?.retryNow() }),
    [sync],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error('useSync must be used inside SyncProvider');
  return value;
}
