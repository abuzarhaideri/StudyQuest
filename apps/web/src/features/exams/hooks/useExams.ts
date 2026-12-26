'use client';

import { useCallback, useEffect, useState } from 'react';
import { dayEndUtcMs } from '@studyquest/shared';
import { getDb } from '@/lib/db/db';
import { runtimeTimezone, todayLocal } from '@/lib/db/dayKey';
import { userMessage } from '@/lib/db/errors';
import {
  addExam,
  pastExams,
  removeExam,
  upcomingExams,
  updateExam,
  type ExamInput,
  type ExamPatch,
} from '@/lib/db/exams';
import type { Exam, Subject } from '@/lib/db/schema';
import { listSubjects } from '@/lib/db/subjects';

export interface UseExamsState {
  /** The local day the split below was made for. */
  today: string;
  upcoming: Exam[];
  past: Exam[];
  subjects: Subject[];
  /** True until the first load finishes; later reloads keep the lists visible. */
  loading: boolean;
  error: string | null;
  add: (input: ExamInput) => Promise<void>;
  update: (id: string, patch: ExamPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reload: () => Promise<void>;
}

/** The current local day; changes at midnight while the page stays open. */
function useToday(): string {
  const [today, setToday] = useState(() => todayLocal());

  useEffect(() => {
    let timeout: number | undefined;
    const check = () => {
      setToday(todayLocal());
      // Set again each time, because the clock may have been turned back meanwhile.
      window.clearTimeout(timeout);
      const untilMidnight = dayEndUtcMs(today, runtimeTimezone()) - Date.now();
      timeout = window.setTimeout(check, Math.max(0, untilMidnight) + 1000);
    };
    check();
    // Timers stop while the device sleeps, so check again when the page returns.
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);

  return today;
}

/** Exams split at the local day boundary, plus changes (Requirements 6.1-6.6). */
export function useExams(): UseExamsState {
  const today = useToday();
  const [upcoming, setUpcoming] = useState<Exam[]>([]);
  const [past, setPast] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const db = getDb();
      const [nextUpcoming, nextPast, nextSubjects] = await Promise.all([
        upcomingExams(db, today),
        pastExams(db, today),
        listSubjects(db),
      ]);
      setUpcoming(nextUpcoming);
      setPast(nextPast);
      setSubjects(nextSubjects);
      setError(null);
    } catch (err) {
      setError(userMessage(err, 'Your exams could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (input: ExamInput) => {
      await addExam(getDb(), input);
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: ExamPatch) => {
      await updateExam(getDb(), id, patch);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string) => {
      await removeExam(getDb(), id);
      await reload();
    },
    [reload],
  );

  return { today, upcoming, past, subjects, loading, error, add, update, remove, reload };
}
