'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { userMessage } from '@/lib/db/errors';
import type { CheckpointKey, Subject, Topic } from '@/lib/db/schema';
import { getSubject, updateSubject, type SubjectPatch } from '@/lib/db/subjects';
import {
  addTopic,
  deleteTopicWithSnapshots,
  listTopicsBySubject,
  toggleCheckpoint,
  updateTopic,
  type TopicPatch,
} from '@/lib/db/topics';

export interface UseSubjectDetailState {
  /** Undefined until loaded, null when no such subject exists. */
  subject: Subject | null | undefined;
  topics: Topic[];
  error: string | null;
  updateSubject: (patch: SubjectPatch) => Promise<void>;
  addTopic: (input: { name: string; note: string }) => Promise<void>;
  updateTopic: (id: string, patch: TopicPatch) => Promise<void>;
  removeTopic: (id: string) => Promise<void>;
  toggle: (id: string, key: CheckpointKey) => Promise<void>;
  reload: () => Promise<void>;
}

/** One subject and its topics (Requirements 4.4-4.9). */
export function useSubjectDetail(subjectId: string): UseSubjectDetailState {
  const [subject, setSubject] = useState<Subject | null | undefined>(undefined);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const db = getDb();
      const [nextSubject, nextTopics] = await Promise.all([
        getSubject(db, subjectId),
        listTopicsBySubject(db, subjectId),
      ]);
      setSubject(nextSubject ?? null);
      setTopics(nextTopics);
      setError(null);
    } catch (err) {
      setError(userMessage(err, 'This subject could not be loaded.'));
    }
  }, [subjectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Runs a write, then shows the stored result. */
  const change = useCallback(
    async (write: Promise<unknown>) => {
      await write;
      await reload();
    },
    [reload],
  );

  return {
    subject,
    topics,
    error,
    updateSubject: (patch) => change(updateSubject(getDb(), subjectId, patch)),
    addTopic: ({ name, note }) => change(addTopic(getDb(), { subjectId, name, note })),
    updateTopic: (id, patch) => change(updateTopic(getDb(), id, patch)),
    removeTopic: (id) => change(deleteTopicWithSnapshots(getDb(), id)),
    toggle: (id, key) => change(toggleCheckpoint(getDb(), id, key)),
    reload,
  };
}
