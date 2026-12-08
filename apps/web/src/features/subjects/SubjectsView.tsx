'use client';

import { useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { listTopicsBySubject } from '@/lib/db';
import { useSubjects } from './hooks/useSubjects';
import { SubjectList } from './SubjectList';

/**
 * Subjects page view — loads topic counts alongside subjects.
 */
export function SubjectsView() {
  const { subjects, loading, error, add, update, remove } = useSubjects();
  const [topicCounts, setTopicCounts] = useState<Record<string, number>>({});

  // Load topic counts whenever subjects list changes
  useEffect(() => {
    if (subjects.length === 0) {
      setTopicCounts({});
      return;
    }
    async function loadCounts() {
      const db = getDb();
      const entries = await Promise.all(
        subjects.map(async (s) => {
          const topics = await listTopicsBySubject(db, s.id);
          return [s.id, topics.length] as [string, number];
        }),
      );
      setTopicCounts(Object.fromEntries(entries));
    }
    void loadCounts();
  }, [subjects]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Subjects</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Organise your subjects and topics. Track progress with four checkpoints per topic.
        </p>
      </div>
      <SubjectList
        subjects={subjects}
        topicCounts={topicCounts}
        loading={loading}
        error={error}
        onAdd={add}
        onUpdate={update}
        onDelete={remove}
      />
    </div>
  );
}
