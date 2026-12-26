'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { userMessage } from '@/lib/db/errors';
import type { Subject, Topic } from '@/lib/db/schema';
import { listSubjects } from '@/lib/db/subjects';
import { listTopics } from '@/lib/db/topics';

export interface SubjectsAndTopics {
  subjects: Subject[];
  topics: Topic[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

/** Every subject and topic, for pickers and name lookups. */
export function useSubjectsAndTopics(): SubjectsAndTopics {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const db = getDb();
      const [nextSubjects, nextTopics] = await Promise.all([
        listSubjects(db),
        listTopics(db),
      ]);
      setSubjects(nextSubjects);
      setTopics(nextTopics);
      setError(null);
    } catch (err) {
      setError(userMessage(err, 'Your subjects could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { subjects, topics, loading, error, reload };
}
