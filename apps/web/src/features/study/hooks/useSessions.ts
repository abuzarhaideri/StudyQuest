'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { minutesPerDay } from '@/lib/calculations/dailyTotals';
import { getDb } from '@/lib/db/db';
import { userMessage } from '@/lib/db/errors';
import {
  addSession,
  removeSession,
  sessionsByRange,
  updateSession,
  type SessionInput,
  type SessionPatch,
  type SessionQuery,
} from '@/lib/db/sessions';
import type { StudySession } from '@/lib/db/schema';
import { watchTimerState } from '@/lib/db/timerState';

export interface UseSessionsState {
  /** Sessions matching the query, most recent first. */
  sessions: StudySession[];
  /**
   * Study time per day of all sessions, or of the chosen subject: what the rest of
   * the app shows for the day, whatever the dates of the query.
   */
  minutesOfDay: ReadonlyMap<string, number>;
  /** True until the first load finishes; later reloads keep the list visible. */
  loading: boolean;
  error: string | null;
  add: (input: SessionInput) => Promise<void>;
  update: (id: string, patch: SessionPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

/** Loads the sessions matching `query` and re-reads them after every change. */
export function useSessions(query: SessionQuery = {}): UseSessionsState {
  const { fromDay, toDay, subjectId } = query;
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [minutesOfDay, setMinutesOfDay] = useState<ReadonlyMap<string, number>>(
    new Map(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latestLoad = useRef(0);

  const reload = useCallback(async () => {
    const load = ++latestLoad.current;
    try {
      const [found, all] = await Promise.all([
        sessionsByRange(getDb(), { fromDay, toDay, subjectId }),
        sessionsByRange(getDb(), {}),
      ]);
      // A slower, older query must not overwrite the current filter's result.
      if (load !== latestLoad.current) return;
      setSessions(found.reverse());
      setMinutesOfDay(minutesPerDay(all, subjectId));
      setError(null);
    } catch (err) {
      if (load !== latestLoad.current) return;
      setError(userMessage(err, 'Your sessions could not be loaded.'));
    }
    setLoading(false);
  }, [fromDay, toDay, subjectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // A timer can finish, here or in another tab, while this list is open.
  useEffect(() => {
    let savedId: string | null = null;
    return watchTimerState(
      getDb(),
      (run) => {
        const nextId = run?.completedSessionId ?? null;
        if (nextId !== null && nextId !== savedId) void reload();
        savedId = nextId;
      },
      () => {
        // The list's own load reports storage problems.
      },
    );
  }, [reload]);

  const add = useCallback(
    async (input: SessionInput) => {
      await addSession(getDb(), input);
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: SessionPatch) => {
      await updateSession(getDb(), id, patch);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string) => {
      await removeSession(getDb(), id);
      await reload();
    },
    [reload],
  );

  return { sessions, minutesOfDay, loading, error, add, update, remove, reload };
}
