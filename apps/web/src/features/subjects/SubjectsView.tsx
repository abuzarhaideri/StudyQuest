'use client';

import { useSubjects } from './hooks/useSubjects';
import { SubjectList } from './SubjectList';

/** Subjects page: every subject with its topic count and progress. */
export function SubjectsView() {
  const { subjects, topics, loading, error, reload, add, update, remove } = useSubjects();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Subjects</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Organise your subjects and topics. Track progress with four checkpoints per
          topic.
        </p>
      </div>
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
    </div>
  );
}
