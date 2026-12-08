'use client';

import { useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { getSubject } from '@/lib/db';
import type { Subject } from '@/lib/db';
import { useSubjects } from './hooks/useSubjects';
import { useTopics } from './hooks/useTopics';
import { SubjectDetail } from './SubjectDetail';

interface SubjectDetailViewProps {
  subjectId: string;
}

/**
 * Client-side data wrapper for the subject detail route.
 * Loads the specific subject and passes operations down.
 */
export function SubjectDetailView({ subjectId }: SubjectDetailViewProps) {
  const [subject, setSubject] = useState<Subject | null>(null);
  const [subjectLoading, setSubjectLoading] = useState(true);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const { update: updateSubject } = useSubjects();
  const {
    topics,
    ratios,
    loading: topicsLoading,
    error: topicsError,
    add: addTopic,
    update: updateTopic,
    remove: removeTopic,
    toggle: toggleCheckpoint,
  } = useTopics(subjectId);

  // Load the specific subject
  useEffect(() => {
    setSubjectLoading(true);
    setSubjectError(null);
    async function load() {
      try {
        const db = getDb();
        const s = await getSubject(db, subjectId);
        if (!s) {
          setSubjectError('Subject not found.');
        } else {
          setSubject(s);
        }
      } catch (err) {
        setSubjectError(err instanceof Error ? err.message : 'Failed to load subject.');
      } finally {
        setSubjectLoading(false);
      }
    }
    void load();
  }, [subjectId]);

  // After an update, re-read the subject from the DB
  async function handleUpdateSubject(id: string, patch: Parameters<typeof updateSubject>[1]) {
    const updated = await updateSubject(id, patch);
    setSubject(updated);
    return updated;
  }

  return (
    <SubjectDetail
      subject={subject}
      subjectLoading={subjectLoading}
      subjectError={subjectError}
      onUpdateSubject={handleUpdateSubject}
      topics={topics}
      topicRatios={ratios}
      topicsLoading={topicsLoading}
      topicsError={topicsError}
      onAddTopic={addTopic}
      onUpdateTopic={updateTopic}
      onDeleteTopic={removeTopic}
      onToggleCheckpoint={toggleCheckpoint}
    />
  );
}
