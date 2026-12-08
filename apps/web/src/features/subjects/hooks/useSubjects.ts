'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import {
  addSubject,
  deleteSubjectWithSnapshots,
  listSubjects,
  updateSubject,
} from '@/lib/db';
import type { Subject, SubjectInput, SubjectPatch } from '@/lib/db';

export interface UseSubjectsState {
  subjects: Subject[];
  loading: boolean;
  error: string | null;
  add: (input: SubjectInput) => Promise<Subject>;
  update: (id: string, patch: SubjectPatch) => Promise<Subject>;
  remove: (id: string) => Promise<{ sessions: number; topics: number }>;
  reload: () => Promise<void>;
}

/**
 * Hook that loads subjects from Dexie and exposes CRUD operations.
 * Requirements 4.1–4.3.
 */
export function useSubjects(): UseSubjectsState {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const list = await listSubjects(db);
      setSubjects(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subjects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (input: SubjectInput): Promise<Subject> => {
      const db = getDb();
      const subject = await addSubject(db, input);
      await reload();
      return subject;
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: SubjectPatch): Promise<Subject> => {
      const db = getDb();
      const subject = await updateSubject(db, id, patch);
      await reload();
      return subject;
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string) => {
      const db = getDb();
      const result = await deleteSubjectWithSnapshots(db, id);
      await reload();
      return result;
    },
    [reload],
  );

  return { subjects, loading, error, add, update, remove, reload };
}
