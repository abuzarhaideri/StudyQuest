'use client';

import { useSubjects } from './hooks/useSubjects';
import { SubjectList } from './SubjectList';

/** Subjects page: every subject with its topic count and progress. */
export function SubjectsView() {
  const { subjects, topics, loading, error, reload, add, update, remove } = useSubjects();

  return (
    <SubjectList
      subjects={subjects}
      topics={topics}
      loading={loading}
      error={error}
      onRetry={reload}
      onAdd={add}
      onUpdate={update}
      onDelete={remove}
    />
  );
}
