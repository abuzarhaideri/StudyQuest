'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { apiClient, cloudApi } from '@/lib/api';
import { AuthStore, type AuthState, type SessionNews } from './authStore';

const CHANNEL = 'studyquest.session';
const RECHECK_MS = 60_000;

/** One announcement per channel instance, so the sending tab does not hear itself. */
let channel: BroadcastChannel | null = null;

const store = new AuthStore(apiClient, cloudApi, (news) => channel?.postMessage(news));

interface AuthContextValue {
  state: AuthState;
  /** Asks again after the API could not be reached. */
  recheck: () => Promise<void>;
  store: AuthStore;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Finds out in the background whether someone is signed in. It renders its children
 * at once and local features never read it, so a slow or dead API costs them nothing.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const { status } = state;

  useEffect(() => {
    if (!apiClient.configured) return;
    void store.refresh();
    if (typeof BroadcastChannel === 'undefined') return;
    const opened = new BroadcastChannel(CHANNEL);
    opened.onmessage = (event: MessageEvent<SessionNews>) =>
      store.heardFromOtherTab(event.data);
    channel = opened;
    return () => {
      opened.close();
      if (channel === opened) channel = null;
    };
  }, []);

  useEffect(() => {
    if (status !== 'signed-in' && status !== 'unknown') return;
    const recheck = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void store.refresh();
      }
    };
    window.addEventListener('online', recheck);
    document.addEventListener('visibilitychange', recheck);
    const timer = status === 'unknown' ? setInterval(recheck, RECHECK_MS) : undefined;
    return () => {
      window.removeEventListener('online', recheck);
      document.removeEventListener('visibilitychange', recheck);
      clearInterval(timer);
    };
  }, [status]);

  const value = useMemo(() => ({ state, recheck: store.refresh, store }), [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
