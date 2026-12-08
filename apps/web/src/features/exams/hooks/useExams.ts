'use client';

/**
 * useExams — hook for exam management (Requirements 6.1–6.6).
 *
 * Loads all exams from IndexedDB, splits them into upcoming/past,
 * and exposes add/update/remove operations.
 */

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { addExam, updateExam, removeExam, upcomingExams, pastExams } from '@/lib/db/exams';
import type { Exam } from '@/lib/db/schema';
import type { ExamInput, ExamPatch } from '@/lib/db/exams';

export interface UseExamsState {
  upcoming: Exam[];
  past: Exam[];
  loading: boolean;
  error: string | null;
  add: (input: ExamInput) => Promise<Exam>;
  update: (id: string, patch: ExamPatch) => Promise<Exam>;
  remove: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

export function useExams(): UseExamsState {
  const [upcoming, setUpcoming] = useState<Exam[]>([]);
  const [past, setPast] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const [up, p] = await Promise.all([upcomingExams(db), pastExams(db)]);
      setUpcoming(up);
      setPast(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load exams.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (input: ExamInput): Promise<Exam> => {
      const db = getDb();
      const exam = await addExam(db, input);
      await reload();
      return exam;
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: ExamPatch): Promise<Exam> => {
      const db = getDb();
      const exam = await updateExam(db, id, patch);
      await reload();
      return exam;
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const db = getDb();
      await removeExam(db, id);
      await reload();
    },
    [reload],
  );

  return { upcoming, past, loading, error, add, update, remove, reload };
}
