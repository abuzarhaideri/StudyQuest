'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BookOpen, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { userMessage } from '@/lib/db/errors';
import type { Subject, Topic } from '@/lib/db/schema';
import type { SubjectInput } from '@/lib/db/subjects';
import { computeCheckpointRatios } from '@/lib/calculations/subjectProgress';
import {
  ICON_BUTTON,
  ICON_BUTTON_DANGER,
  buttonClass,
} from '@/components/ui/buttonStyles';
import { CARD } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadError } from '@/components/ui/LoadError';
import { PageHeader } from '@/components/ui/PageHeader';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import { automaticColor, subjectColors } from './subjectColors';
import { SubjectForm } from './SubjectForm';
import { subjectPath } from './topicAddress';
import type { UseSubjectsState } from './hooks/useSubjects';

/** Focus returns to these buttons when the form they opened closes. */
const ADD_BUTTON_ID = 'add-subject';
const editButtonId = (subject: Subject) => `edit-subject-${subject.id}`;

interface SubjectListProps {
  subjects: Subject[];
  topics: Topic[];
  loading: boolean;
  error: string | null;
  onRetry: () => Promise<void>;
  onAdd: UseSubjectsState['add'];
  onUpdate: UseSubjectsState['update'];
  onDelete: UseSubjectsState['remove'];
}

function percentDone(topics: Topic[]): number {
  return topics.length === 0
    ? 0
    : Math.round(computeCheckpointRatios(topics).overall * 100);
}

function topicSummary(topics: Topic[]): string {
  if (topics.length === 0) return 'No topics';
  return `${topics.length} topic${topics.length === 1 ? '' : 's'}, ${percentDone(topics)}% done`;
}

/**
 * Subject list with inline add, inline rename, and confirmation-dialog delete.
 * Requirements 4.1–4.3.
 */
export function SubjectList({
  subjects,
  topics,
  loading,
  error,
  onRetry,
  onAdd,
  onUpdate,
  onDelete,
}: SubjectListProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const colors = subjectColors(subjects);

  function clearMessages() {
    setDeleteError(null);
    setNotice(null);
  }

  async function handleAdd(input: SubjectInput) {
    clearMessages();
    await onAdd(input);
    setShowAdd(false);
    setNotice(`Added subject "${input.name.trim()}".`);
  }

  async function handleEdit(id: string, input: SubjectInput) {
    clearMessages();
    await onUpdate(id, input);
    setEditingId(null);
    setNotice(`Saved subject "${input.name.trim()}".`);
  }

  async function handleDelete(subject: Subject) {
    clearMessages();
    try {
      await onDelete(subject.id);
      setNotice(`Deleted subject "${subject.name}".`);
    } catch (err) {
      setDeleteError(userMessage(err, 'The subject could not be deleted.'));
    }
    // Last, so that the row is gone when the dialog hands focus back.
    setDeleteTarget(null);
  }

  const canAdd = !showAdd && !loading && error === null;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Subjects"
        description="Open a subject for its topics, or change its name and color here."
        actions={
          canAdd && (
            <button
              type="button"
              id={ADD_BUTTON_ID}
              onClick={() => setShowAdd(true)}
              className={buttonClass()}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add subject
            </button>
          )
        }
      />

      {loading && <LoadingSkeleton label="Loading subjects" />}
      {error && <LoadError message={error} onRetry={() => void onRetry()} />}

      {showAdd && (
        <div className={`${CARD} p-5`}>
          <SubjectForm
            title="Add subject"
            nameLabel="New subject name"
            submitLabel="Add subject"
            automaticColor={automaticColor(subjects)}
            returnFocusTo={ADD_BUTTON_ID}
            failureMessage="The subject could not be added."
            onSave={handleAdd}
            onCancel={() => setShowAdd(false)}
          />
        </div>
      )}
      <Notice message={notice} />
      {deleteError && (
        <p role="alert" className="text-sm text-danger">
          {deleteError}
        </p>
      )}

      {!loading && !error && subjects.length === 0 && !showAdd && (
        <EmptyState
          icon={BookOpen}
          title="No subjects yet"
          description="Add a subject to start organizing your study topics."
        />
      )}
      {!loading && !error && subjects.length > 0 && (
        <ul className={`divide-y divide-border ${CARD}`} aria-label="Subject list">
          {subjects.map((subject) => {
            if (editingId === subject.id) {
              return (
                <li key={subject.id} className="p-5">
                  <SubjectForm
                    title={`Edit subject ${subject.name}`}
                    nameLabel="Subject name"
                    submitLabel="Save changes"
                    automaticColor={automaticColor(subjects, subject.id)}
                    initial={subject}
                    returnFocusTo={editButtonId(subject)}
                    failureMessage="The subject could not be updated."
                    onSave={(input) => handleEdit(subject.id, input)}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              );
            }
            const own = topics.filter(({ subjectId }) => subjectId === subject.id);
            const color = colors.get(subject.id);
            return (
              <li key={subject.id} className="flex items-center gap-1 pr-3">
                <Link
                  href={subjectPath(subject.id)}
                  className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg py-4 pl-5 pr-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded forced-color-adjust-none"
                    style={{ background: color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 gap-6 sm:flex sm:items-center">
                    <span className="block min-w-0 flex-1 break-words font-medium group-hover:text-accent">
                      {subject.name}
                    </span>
                    <span className="block shrink-0 text-sm text-muted-foreground sm:w-36">
                      {topicSummary(own)}
                    </span>
                    <span
                      aria-hidden="true"
                      className="hidden h-2 w-40 shrink-0 overflow-hidden rounded-full bg-muted forced-color-adjust-none md:block"
                    >
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${percentDone(own)}%`, background: color }}
                      />
                    </span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
                <button
                  type="button"
                  id={editButtonId(subject)}
                  onClick={() => setEditingId(subject.id)}
                  aria-label={`Edit subject ${subject.name}`}
                  className={ICON_BUTTON}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(subject)}
                  aria-label={`Delete subject ${subject.name}`}
                  className={ICON_BUTTON_DANGER}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {deleteTarget && (
        <ConfirmDialog
          open={true}
          title={`Delete "${deleteTarget.name}"?`}
          message="This will permanently delete the subject and all its topics. Study sessions and exams are kept and still show their names."
          confirmLabel="Delete"
          onConfirm={() => handleDelete(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
          dangerous
        />
      )}
    </div>
  );
}
