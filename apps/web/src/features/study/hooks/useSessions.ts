'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import {
  addSession,
  findConflicts,
  listSubjects,
  removeSession,
  sessionsByRange,
  updateSession,
} from '@/lib/db';
import type {
  SessionInput,
  SessionPatch,
  SessionQuery,
  StudySession,
  Subject,
} from '@/lib/db';

export interface UseSessionsState {
  sessions: StudySession[];
  subjects: Subject[];
  loading: boolean;
  error: string | null;
  add: (input: SessionInput) => Promise<StudySession>;
  update: (id: string, patch: SessionPatch) => Promise<StudySession>;
  remove: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

/**
 * Hook that loads sessions from Dexie, exposes CRUD operations and
 * re-fetches after each mutation. Subjects list is loaded for the
 * dropdown and subject-name display.
 */
export function useSessions(query: SessionQuery = {}): UseSessionsState {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const [sess, subs] = await Promise.all([
        sessionsByRange(db, query),
        listSubjects(db),
      ]);
      // Most-recent first
      const sorted = [...sess].sort(
        (a, b) =>
          new Date(b.startedAtUtc).getTime() - new Date(a.startedAtUtc).getTime(),
      );
      setSessions(sorted);
      setSubjects(subs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sessions.');
    } finally {
      setLoading(false);
    }
  }, [query.fromDay, query.toDay, query.subjectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (input: SessionInput): Promise<StudySession> => {
      const db = getDb();
      const session = await addSession(db, input);
      await reload();
      return session;
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: SessionPatch): Promise<StudySession> => {
      const db = getDb();
      const session = await updateSession(db, id, patch);
      await reload();
      return session;
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const db = getDb();
      await removeSession(db, id);
      await reload();
    },
    [reload],
  );

  return { sessions, subjects, loading, error, add, update, remove, reload };
}

/** Standalone helper: check conflicts without going through the hook. */
export async function checkConflicts(
  startedAtUtc: string,
  durationMin: number,
  excludeId?: string,
) {
  const db = getDb();
  return findConflicts(db, startedAtUtc, durationMin, excludeId);
}
