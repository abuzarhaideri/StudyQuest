'use client';

import { useCallback, useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import {
  addTopic,
  checkpointRatios,
  deleteTopicWithSnapshots,
  listTopicsBySubject,
  toggleCheckpoint,
  updateTopic,
} from '@/lib/db';
import type { CheckpointKey, Topic, TopicInput, TopicPatch } from '@/lib/db';

export interface CheckpointRatios {
  perCheckpoint: Record<CheckpointKey, number>;
  overall: number;
}

export interface UseTopicsState {
  topics: Topic[];
  ratios: CheckpointRatios | null;
  loading: boolean;
  error: string | null;
  add: (input: TopicInput) => Promise<Topic>;
  update: (id: string, patch: TopicPatch) => Promise<Topic>;
  remove: (id: string) => Promise<number>;
  toggle: (id: string, key: CheckpointKey) => Promise<Topic>;
  reload: () => Promise<void>;
}

/**
 * Hook for topics within a specific subject. Requirements 4.4–4.7, 4.9.
 */
export function useTopics(subjectId: string): UseTopicsState {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [ratios, setRatios] = useState<CheckpointRatios | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const [list, r] = await Promise.all([
        listTopicsBySubject(db, subjectId),
        checkpointRatios(db, subjectId),
      ]);
      setTopics(list);
      setRatios(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load topics.');
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useCallback(
    async (input: TopicInput): Promise<Topic> => {
      const db = getDb();
      const topic = await addTopic(db, input);
      await reload();
      return topic;
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: TopicPatch): Promise<Topic> => {
      const db = getDb();
      const topic = await updateTopic(db, id, patch);
      await reload();
      return topic;
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string): Promise<number> => {
      const db = getDb();
      const count = await deleteTopicWithSnapshots(db, id);
      await reload();
      return count;
    },
    [reload],
  );

  const toggle = useCallback(
    async (id: string, key: CheckpointKey): Promise<Topic> => {
      const db = getDb();
      const topic = await toggleCheckpoint(db, id, key);
      await reload();
      return topic;
    },
    [reload],
  );

  return { topics, ratios, loading, error, add, update, remove, toggle, reload };
}
