'use client';

import { useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Edit2, Loader2, Plus, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { DuplicateNameError, RepositoryError } from '@/lib/db/errors';
import type { Subject, Topic } from '@/lib/db';
import type { CheckpointKey } from '@/lib/db/schema';
import { CHECKPOINT_KEYS } from '@/lib/db/schema';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CheckpointToggles } from './checkpoints/CheckpointToggles';
import type { UseTopicsState } from './hooks/useTopics';
import type { UseSubjectsState } from './hooks/useSubjects';

interface SubjectDetailProps {
  subject: Subject | null;
  subjectLoading: boolean;
  subjectError: string | null;
  onUpdateSubject: UseSubjectsState['update'];
  topics: Topic[];
  topicRatios: UseTopicsState['ratios'];
  topicsLoading: boolean;
  topicsError: string | null;
  onAddTopic: UseTopicsState['add'];
  onUpdateTopic: UseTopicsState['update'];
  onDeleteTopic: UseTopicsState['remove'];
  onToggleCheckpoint: UseTopicsState['toggle'];
}

/**
 * Subject detail view: editable subject name + topic list with
 * add/edit/delete and independent checkpoint toggles.
 * Requirements 4.4–4.9.
 */
export function SubjectDetail({
  subject,
  subjectLoading,
  subjectError,
  onUpdateSubject,
  topics,
  topicRatios,
  topicsLoading,
  topicsError,
  onAddTopic,
  onUpdateTopic,
  onDeleteTopic,
  onToggleCheckpoint,
}: SubjectDetailProps) {
  // Subject name editing
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaving, setNameSaving] = useState(false);

  // Add topic
  const [showAdd, setShowAdd] = useState(false);
  const [newTopicName, setNewTopicName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  // Edit topic
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editTopicName, setEditTopicName] = useState('');
  const [editTopicNote, setEditTopicNote] = useState('');
  const [editTopicError, setEditTopicError] = useState<string | null>(null);
  const [editTopicSubmitting, setEditTopicSubmitting] = useState(false);

  // Delete topic
  const [deleteTarget, setDeleteTarget] = useState<Topic | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (subjectLoading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
        Loading subject…
      </div>
    );
  }

  if (subjectError || !subject) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {subjectError ?? 'Subject not found.'}
      </div>
    );
  }

  async function saveSubjectName() {
    if (!nameValue.trim()) {
      setNameError('Name is required.');
      return;
    }
    setNameSaving(true);
    setNameError(null);
    try {
      await onUpdateSubject(subject!.id, { name: nameValue.trim() });
      setEditingName(false);
    } catch (err) {
      if (err instanceof DuplicateNameError) {
        setNameError(err.message);
      } else {
        setNameError(err instanceof Error ? err.message : 'Failed to update name.');
      }
    } finally {
      setNameSaving(false);
    }
  }

  async function handleAddTopic(e: React.FormEvent) {
    e.preventDefault();
    if (!newTopicName.trim()) {
      setAddError('Topic name is required.');
      return;
    }
    setAddSubmitting(true);
    setAddError(null);
    try {
      await onAddTopic({ subjectId: subject!.id, name: newTopicName.trim() });
      setShowAdd(false);
      setNewTopicName('');
    } catch (err) {
      if (err instanceof DuplicateNameError) {
        setAddError(err.message);
      } else {
        setAddError(err instanceof Error ? err.message : 'Failed to add topic.');
      }
    } finally {
      setAddSubmitting(false);
    }
  }

  function startEditTopic(topic: Topic) {
    setEditingTopicId(topic.id);
    setEditTopicName(topic.name);
    setEditTopicNote(topic.note ?? '');
    setEditTopicError(null);
  }

  async function saveEditTopic(id: string) {
    if (!editTopicName.trim()) {
      setEditTopicError('Topic name is required.');
      return;
    }
    setEditTopicSubmitting(true);
    setEditTopicError(null);
    try {
      await onUpdateTopic(id, {
        name: editTopicName.trim(),
        note: editTopicNote.trim() || null,
      });
      setEditingTopicId(null);
    } catch (err) {
      if (err instanceof DuplicateNameError) {
        setEditTopicError(err.message);
      } else if (err instanceof RepositoryError) {
        setEditTopicError(err.message);
      } else {
        setEditTopicError(err instanceof Error ? err.message : 'Failed to update topic.');
      }
    } finally {
      setEditTopicSubmitting(false);
    }
  }

  async function confirmDeleteTopic(topic: Topic) {
    setDeleteError(null);
    try {
      await onDeleteTopic(topic.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete topic.');
      setDeleteTarget(null);
    }
  }

  const overallPct = topicRatios ? Math.round(topicRatios.overall * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Back link */}
      <Link
        href="/subjects"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All subjects
      </Link>

      {/* Subject header */}
      <div className="flex items-center gap-3">
        {editingName ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveSubjectName();
            }}
            className="flex flex-1 items-center gap-2"
          >
            <input
              type="text"
              value={nameValue}
              onChange={(e) => setNameValue(e.target.value)}
              autoFocus
              aria-label="Subject name"
              className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-lg font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {nameError && (
              <p role="alert" className="text-xs text-red-600">
                {nameError}
              </p>
            )}
            <button
              type="submit"
              disabled={nameSaving}
              aria-label="Save subject name"
              className="rounded p-1.5 text-primary hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors disabled:opacity-50"
            >
              <Check className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setEditingName(false)}
              aria-label="Cancel editing"
              className="rounded p-1.5 text-muted-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <>
            <h1 className="flex-1 text-2xl font-bold text-foreground">{subject.name}</h1>
            <button
              type="button"
              onClick={() => {
                setNameValue(subject.name);
                setNameError(null);
                setEditingName(true);
              }}
              aria-label="Edit subject name"
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
            >
              <Edit2 className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* Progress summary */}
      {topics.length > 0 && (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">
              {topics.length} topic{topics.length !== 1 ? 's' : ''}
            </span>
            <span className="font-medium text-foreground">
              {overallPct}% overall
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${overallPct}%` }}
              aria-label={`${overallPct}% overall complete`}
            />
          </div>
          {/* Per-checkpoint completion fractions (Requirement 4.8) */}
          {topicRatios && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
              {(CHECKPOINT_KEYS as readonly CheckpointKey[]).map((key) => {
                const done = Math.round((topicRatios.perCheckpoint[key] ?? 0) * topics.length);
                return (
                  <span key={key} className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{done}/{topics.length}</span>
                    {' '}
                    {key === 'earlyBird' ? 'Early-bird'
                      : key === 'intermediate' ? 'Intermediate'
                      : key === 'revisionDone' ? 'Revision done'
                      : 'Pro'}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Topics section */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Topics</h2>
          <button
            type="button"
            onClick={() => {
              setShowAdd(true);
              setNewTopicName('');
              setAddError(null);
            }}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add topic
          </button>
        </div>

        {deleteError && (
          <p role="alert" className="mb-3 text-sm text-red-600">
            {deleteError}
          </p>
        )}

        {topicsLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading…
          </div>
        ) : topicsError ? (
          <p className="text-sm text-red-600">{topicsError}</p>
        ) : (
          <ul className="space-y-3" aria-label="Topic list">
            {topics.length === 0 && !showAdd && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                No topics yet. Add your first topic to track progress.
              </li>
            )}

            {topics.map((topic) => (
              <li
                key={topic.id}
                className="rounded-xl border border-border bg-card p-4"
              >
                {editingTopicId === topic.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEditTopic(topic.id);
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <input
                        type="text"
                        value={editTopicName}
                        onChange={(e) => setEditTopicName(e.target.value)}
                        autoFocus
                        aria-label="Topic name"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                    <div>
                      <textarea
                        value={editTopicNote}
                        onChange={(e) => setEditTopicNote(e.target.value)}
                        rows={2}
                        aria-label="Topic notes"
                        placeholder="Notes (optional)"
                        className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                      />
                    </div>
                    {editTopicError && (
                      <p role="alert" className="text-xs text-red-600">
                        {editTopicError}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={editTopicSubmitting}
                        className="flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTopicId(null)}
                        className="flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-card-foreground">
                          {topic.name}
                        </p>
                        {topic.note && (
                          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                            {topic.note}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditTopic(topic)}
                          aria-label={`Edit topic ${topic.name}`}
                          className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(topic)}
                          aria-label={`Delete topic ${topic.name}`}
                          className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-400 transition-colors dark:hover:bg-red-950"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Four independent checkpoints */}
                    <CheckpointToggles
                      topicId={topic.id}
                      checkpoints={topic.checkpoints}
                      onToggle={(id, key) => void onToggleCheckpoint(id, key)}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {/* Add topic form */}
        {showAdd && (
          <form
            onSubmit={handleAddTopic}
            className="mt-3 flex items-start gap-2 rounded-xl border border-border bg-card px-4 py-3"
            aria-label="Add topic"
          >
            <div className="flex-1">
              <input
                type="text"
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="Topic name"
                aria-label="New topic name"
                aria-describedby={addError ? 'add-topic-error' : undefined}
                aria-invalid={!!addError}
                autoFocus
                className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
              {addError && (
                <p id="add-topic-error" role="alert" className="mt-1 text-xs text-red-600">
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
                setNewTopicName('');
                setAddError(null);
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      {/* Delete topic dialog */}
      {deleteTarget && (
        <ConfirmDialog
          open={true}
          title={`Delete topic "${deleteTarget.name}"?`}
          message="This will remove the topic. Study sessions linked to it will keep their historical record with a snapshot of the topic name."
          confirmLabel="Delete"
          onConfirm={() => confirmDeleteTopic(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
          dangerous
        />
      )}
    </div>
  );
}
