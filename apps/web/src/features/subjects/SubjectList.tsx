'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  ChevronRight,
  Edit2,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { userMessage } from '@/lib/db/errors';
import type { Subject, Topic } from '@/lib/db/schema';
import type { SubjectInput } from '@/lib/db/subjects';
import { computeCheckpointRatios } from '@/lib/calculations/subjectProgress';
import { buttonClass } from '@/components/ui/buttonStyles';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import { SubjectForm } from './SubjectForm';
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

function topicSummary(topics: Topic[]): string {
  if (topics.length === 0) return 'No topics';
  const percent = Math.round(computeCheckpointRatios(topics).overall * 100);
  return `${topics.length} topic${topics.length === 1 ? '' : 's'}, ${percent}% done`;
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

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
        Loading subjects…
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-danger"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {error}
        <button
          type="button"
          onClick={() => void onRetry()}
          className="ml-auto rounded text-xs underline focus:outline-none focus:ring-2 focus:ring-danger"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Notice message={notice} />
      {deleteError && (
        <p role="alert" className="text-sm text-danger">
          {deleteError}
        </p>
      )}

      {subjects.length === 0 && !showAdd ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <BookOpen
            className="mx-auto mb-3 h-8 w-8 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-foreground">No subjects yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add a subject to start organising your study topics.
          </p>
          <button
            type="button"
            id={ADD_BUTTON_ID}
            onClick={() => setShowAdd(true)}
            className={`mt-4 ${buttonClass('primary')}`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add subject
          </button>
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Subject list">
          {subjects.map((subject) => (
            <li key={subject.id} className="rounded-xl border border-border bg-card">
              {editingId === subject.id ? (
                <SubjectForm
                  title={`Edit subject ${subject.name}`}
                  nameLabel="Subject name"
                  submitLabel="Save subject"
                  cancelLabel="Cancel editing"
                  initial={subject}
                  returnFocusTo={editButtonId(subject)}
                  failureMessage="The subject could not be updated."
                  onSave={(input) => handleEdit(subject.id, input)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div className="flex items-center gap-2 px-4 py-3">
                  <Link
                    // A fragment, unlike a query, is never sent to the web host.
                    href={`/subjects/detail#${subject.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary rounded"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        backgroundColor: subject.color ?? 'var(--color-muted)',
                      }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-medium text-card-foreground">
                        {subject.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {topicSummary(topics.filter((t) => t.subjectId === subject.id))}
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
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(subject)}
                    aria-label={`Delete subject ${subject.name}`}
                    className="rounded p-1.5 text-muted-foreground hover:bg-danger-surface hover:text-danger focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Add form */}
      {showAdd && (
        <div className="rounded-xl border border-border bg-card">
          <SubjectForm
            title="Add subject"
            nameLabel="New subject name"
            submitLabel="Add"
            cancelLabel="Cancel"
            returnFocusTo={ADD_BUTTON_ID}
            failureMessage="The subject could not be added."
            onSave={handleAdd}
            onCancel={() => setShowAdd(false)}
          />
        </div>
      )}

      {subjects.length > 0 && !showAdd && (
        <button
          type="button"
          id={ADD_BUTTON_ID}
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add subject
        </button>
      )}

      {/* Delete confirmation dialog */}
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
