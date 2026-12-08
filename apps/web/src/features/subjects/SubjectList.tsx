'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, BookOpen, ChevronRight, Edit2, Loader2, Plus, Trash2, Check, X } from 'lucide-react';
import { DuplicateNameError } from '@/lib/db/errors';
import type { Subject } from '@/lib/db';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { UseSubjectsState } from './hooks/useSubjects';

interface SubjectListProps {
  subjects: Subject[];
  topicCounts: Record<string, number>;
  loading: boolean;
  error: string | null;
  onAdd: UseSubjectsState['add'];
  onUpdate: UseSubjectsState['update'];
  onDelete: UseSubjectsState['remove'];
}

/**
 * Subject list with inline add, inline rename, and confirmation-dialog delete.
 * Requirements 4.1–4.3.
 */
export function SubjectList({
  subjects,
  topicCounts,
  loading,
  error,
  onAdd,
  onUpdate,
  onDelete,
}: SubjectListProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const addInputRef = useRef<HTMLInputElement>(null);

  const startAdd = useCallback(() => {
    setShowAdd(true);
    setNewName('');
    setAddError(null);
    setTimeout(() => addInputRef.current?.focus(), 0);
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setAddError('Subject name is required.');
      return;
    }
    setAddSubmitting(true);
    setAddError(null);
    try {
      await onAdd({ name: newName.trim() });
      setShowAdd(false);
      setNewName('');
    } catch (err) {
      if (err instanceof DuplicateNameError) {
        setAddError(err.message);
      } else {
        setAddError(err instanceof Error ? err.message : 'Failed to add subject.');
      }
    } finally {
      setAddSubmitting(false);
    }
  }

  function startEdit(subject: Subject) {
    setEditingId(subject.id);
    setEditName(subject.name);
    setEditError(null);
  }

  async function handleEditSave(id: string) {
    if (!editName.trim()) {
      setEditError('Subject name is required.');
      return;
    }
    setEditSubmitting(true);
    setEditError(null);
    try {
      await onUpdate(id, { name: editName.trim() });
      setEditingId(null);
    } catch (err) {
      if (err instanceof DuplicateNameError) {
        setEditError(err.message);
      } else {
        setEditError(err instanceof Error ? err.message : 'Failed to update subject.');
      }
    } finally {
      setEditSubmitting(false);
    }
  }

  async function handleDelete(subject: Subject) {
    setDeleteError(null);
    try {
      await onDelete(subject.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete subject.');
      setDeleteTarget(null);
    }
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
      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {deleteError && (
        <p role="alert" className="text-sm text-red-600">
          {deleteError}
        </p>
      )}

      {subjects.length === 0 && !showAdd ? (
        <div className="rounded-xl border border-dashed border-border p-10 text-center">
          <BookOpen className="mx-auto mb-3 h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">No subjects yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add a subject to start organising your study topics.
          </p>
          <button
            type="button"
            onClick={startAdd}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add subject
          </button>
        </div>
      ) : (
        <ul className="space-y-2" aria-label="Subject list">
          {subjects.map((subject) => (
            <li
              key={subject.id}
              className="rounded-xl border border-border bg-card"
            >
              {editingId === subject.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleEditSave(subject.id);
                  }}
                  className="flex items-center gap-2 px-4 py-3"
                >
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label="Subject name"
                    autoFocus
                    className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  {editError && (
                    <p role="alert" className="ml-2 text-xs text-red-600">
                      {editError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={editSubmitting}
                    aria-label="Save subject name"
                    className="rounded p-1.5 text-primary hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    aria-label="Cancel editing"
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2 px-4 py-3">
                  <Link
                    href={`/subjects/${subject.id}`}
                    className="flex flex-1 items-center gap-3 hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary rounded"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{
                        backgroundColor: subject.color ?? 'var(--color-muted)',
                      }}
                      aria-hidden="true"
                    />
                    <span className="flex-1 text-sm font-medium text-card-foreground">
                      {subject.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {topicCounts[subject.id] ?? 0} topic
                      {(topicCounts[subject.id] ?? 0) !== 1 ? 's' : ''}
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => startEdit(subject)}
                    aria-label={`Edit subject ${subject.name}`}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(subject)}
                    aria-label={`Delete subject ${subject.name}`}
                    className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-400 transition-colors dark:hover:bg-red-950"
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
        <form
          onSubmit={handleAdd}
          className="flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3"
          aria-label="Add subject"
        >
          <div className="flex-1">
            <input
              ref={addInputRef}
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Subject name"
              aria-label="New subject name"
              aria-describedby={addError ? 'add-subject-error' : undefined}
              aria-invalid={!!addError}
              className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {addError && (
              <p id="add-subject-error" role="alert" className="mt-1 text-xs text-red-600">
                {addError}
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={addSubmitting}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            {addSubmitting ? 'Adding…' : 'Add'}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAdd(false);
              setNewName('');
              setAddError(null);
            }}
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            Cancel
          </button>
        </form>
      )}

      {subjects.length > 0 && !showAdd && (
        <button
          type="button"
          onClick={startAdd}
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
          message={`This will permanently delete the subject and all its topics. Study sessions will keep their historical record.`}
          confirmLabel="Delete"
          onConfirm={() => handleDelete(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
          dangerous
        />
      )}
    </div>
  );
}
