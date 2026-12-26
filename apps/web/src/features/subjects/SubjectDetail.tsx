'use client';

import { useState } from 'react';
import { ArrowLeft, Edit2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { userMessage } from '@/lib/db/errors';
import type { CheckpointKey, Subject, Topic } from '@/lib/db/schema';
import { computeCheckpointRatios } from '@/lib/calculations/subjectProgress';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import {
  CHECKPOINT_LABELS,
  CHECKPOINT_ORDER,
  CheckpointToggles,
} from './checkpoints/CheckpointToggles';
import { SubjectNameForm } from './SubjectNameForm';
import { TopicForm } from './TopicForm';
import type { UseSubjectDetailState } from './hooks/useSubjectDetail';

/** Focus returns to these buttons when the form they opened closes. */
const EDIT_NAME_BUTTON_ID = 'edit-subject-name';
const ADD_BUTTON_ID = 'add-topic';
const editButtonId = (topic: Topic) => `edit-topic-${topic.id}`;

interface SubjectDetailProps {
  subject: Subject;
  topics: Topic[];
  onUpdateSubject: UseSubjectDetailState['updateSubject'];
  onAddTopic: UseSubjectDetailState['addTopic'];
  onUpdateTopic: UseSubjectDetailState['updateTopic'];
  onDeleteTopic: UseSubjectDetailState['removeTopic'];
  onToggleCheckpoint: UseSubjectDetailState['toggle'];
}

/**
 * Subject detail: editable name, progress, and topics with notes and
 * independent checkpoints (Requirements 4.4-4.9).
 */
export function SubjectDetail({
  subject,
  topics,
  onUpdateSubject,
  onAddTopic,
  onUpdateTopic,
  onDeleteTopic,
  onToggleCheckpoint,
}: SubjectDetailProps) {
  const [editingName, setEditingName] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Topic | null>(null);
  /** Failure of a topic deletion or checkpoint toggle. */
  const [topicError, setTopicError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function clearMessages() {
    setTopicError(null);
    setNotice(null);
  }

  async function saveSubjectName(name: string) {
    clearMessages();
    await onUpdateSubject({ name });
    setEditingName(false);
    setNotice(`Saved subject "${name.trim()}".`);
  }

  async function handleAddTopic(input: { name: string; note: string }) {
    clearMessages();
    await onAddTopic(input);
    setShowAdd(false);
    setNotice(`Added topic "${input.name.trim()}".`);
  }

  async function saveTopic(id: string, input: { name: string; note: string }) {
    clearMessages();
    await onUpdateTopic(id, input);
    setEditingTopicId(null);
    setNotice(`Saved topic "${input.name.trim()}".`);
  }

  async function confirmDeleteTopic(topic: Topic) {
    clearMessages();
    try {
      await onDeleteTopic(topic.id);
      setNotice(`Deleted topic "${topic.name}".`);
    } catch (err) {
      setTopicError(userMessage(err, 'The topic could not be deleted.'));
    }
    // Last, so that the row is gone when the dialog hands focus back.
    setDeleteTarget(null);
  }

  async function handleToggle(topicId: string, key: CheckpointKey) {
    clearMessages();
    try {
      await onToggleCheckpoint(topicId, key);
    } catch (err) {
      setTopicError(userMessage(err, 'The checkpoint could not be saved.'));
    }
  }

  const progress = computeCheckpointRatios(topics);
  const overallPct = Math.round(progress.overall * 100);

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
          <SubjectNameForm
            initialName={subject.name}
            returnFocusTo={EDIT_NAME_BUTTON_ID}
            onSave={saveSubjectName}
            onCancel={() => setEditingName(false)}
          />
        ) : (
          <>
            <h1 className="min-w-0 flex-1 break-words text-2xl font-bold text-foreground">
              {subject.name}
            </h1>
            <button
              type="button"
              id={EDIT_NAME_BUTTON_ID}
              onClick={() => setEditingName(true)}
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
            <span className="font-medium text-foreground">{overallPct}% overall</span>
          </div>
          <div
            role="progressbar"
            aria-label="Overall topic completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallPct}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-all motion-reduce:transition-none"
              style={{ width: `${overallPct}%` }}
            />
          </div>
          {/* Per-checkpoint completion fractions (Requirement 4.8) */}
          <ul
            aria-label="Topics done per checkpoint"
            className="flex flex-wrap gap-x-4 gap-y-1 pt-1"
          >
            {CHECKPOINT_ORDER.map((key) => (
              <li key={key} className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {Math.round(progress.perCheckpoint[key] * topics.length)}/
                  {topics.length}
                </span>{' '}
                {CHECKPOINT_LABELS[key]}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Topics section */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Topics</h2>
          <button
            type="button"
            id={ADD_BUTTON_ID}
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary rounded transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add topic
          </button>
        </div>

        <div className={notice ? 'mb-3' : undefined}>
          <Notice message={notice} />
        </div>
        {topicError && (
          <p role="alert" className="mb-3 text-sm text-danger">
            {topicError}
          </p>
        )}

        <ul className="space-y-3" aria-label="Topic list">
          {topics.length === 0 && !showAdd && (
            <li className="py-6 text-center text-sm text-muted-foreground">
              No topics yet. Add your first topic to track progress.
            </li>
          )}

          {topics.map((topic) => (
            <li key={topic.id} className="rounded-xl border border-border bg-card p-4">
              {editingTopicId === topic.id ? (
                <TopicForm
                  title={`Edit topic ${topic.name}`}
                  nameLabel="Topic name"
                  noteLabel="Topic notes (optional)"
                  submitLabel="Save"
                  initial={{ name: topic.name, note: topic.note ?? '' }}
                  returnFocusTo={editButtonId(topic)}
                  failureMessage="The topic could not be updated."
                  onSave={(input) => saveTopic(topic.id, input)}
                  onCancel={() => setEditingTopicId(null)}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-card-foreground break-words">
                        {topic.name}
                      </p>
                      {topic.note && (
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                          {topic.note}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        id={editButtonId(topic)}
                        onClick={() => setEditingTopicId(topic.id)}
                        aria-label={`Edit topic ${topic.name}`}
                        className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(topic)}
                        aria-label={`Delete topic ${topic.name}`}
                        className="rounded p-1.5 text-muted-foreground hover:bg-danger-surface hover:text-danger focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Four independent checkpoints */}
                  <CheckpointToggles
                    topicId={topic.id}
                    checkpoints={topic.checkpoints}
                    onToggle={(id, key) => void handleToggle(id, key)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>

        {/* Add topic form */}
        {showAdd && (
          <div className="mt-3 rounded-xl border border-border bg-card p-4">
            <TopicForm
              title="Add topic"
              nameLabel="New topic name"
              noteLabel="New topic notes (optional)"
              submitLabel="Add"
              returnFocusTo={ADD_BUTTON_ID}
              failureMessage="The topic could not be added."
              onSave={handleAddTopic}
              onCancel={() => setShowAdd(false)}
            />
          </div>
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
