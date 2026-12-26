'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { CARD } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { FloatingError } from '@/components/ui/FloatingError';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { buttonClass } from '@/components/ui/buttonStyles';
import { openFragment } from '@/hooks/useFragment';
import { countdown, formatMinutes } from '@/lib/calculations/format';
import { inPathOrder } from '@/lib/calculations/topicPath';
import { tallyCheckpoints } from '@/lib/calculations/topicSheet';
import { RepositoryError, userMessage } from '@/lib/db/errors';
import type { CheckpointKey, Topic } from '@/lib/db/schema';
import type { SubjectActions, SubjectDetailData } from './hooks/useSubjectDetail';
import { automaticColor, subjectColors } from './subjectColors';
import { SubjectForm } from './SubjectForm';
import { SubjectPath, pathStepId } from './SubjectPath';
import { SubjectPills } from './SubjectPills';
import { TopicForm } from './TopicForm';
import { TOPIC_HEADING_ID, TopicPanel } from './TopicPanel';
import { TopicTable, topicLinkId } from './TopicTable';

export const SUBJECT_HEADING_ID = 'subject-name';
/** Focus returns to these buttons when the form they opened closes. */
const EDIT_SUBJECT_ID = 'edit-subject';
const ADD_TOPIC_ID = 'add-topic';

/**
 * Moves focus into a topic that opens and back to where it was opened when it closes. On
 * phones the list is replaced by the topic, so the focused link would otherwise be gone.
 * Returns what to call when a topic is opened from the path instead of its row.
 */
function useTopicFocus(openId: string | null): (topicId: string) => void {
  const fromPath = useRef<string | null>(null);
  const previous = useRef(openId);
  useEffect(() => {
    const closed = previous.current;
    if (closed === openId) return;
    previous.current = openId;
    if (openId !== null) {
      // Opened from its row this time.
      if (fromPath.current !== openId) fromPath.current = null;
      document.getElementById(TOPIC_HEADING_ID)?.focus();
      return;
    }
    if (fromPath.current === closed) {
      fromPath.current = null;
      const step = document.getElementById(pathStepId(closed ?? ''));
      // The path may have moved on, or show fewer steps on a phone.
      if (step?.offsetParent) {
        step.focus();
        return;
      }
    }
    // The table and the phone list both have the link; one of them is hidden.
    for (const prefix of ['row-', 'item-']) {
      document.getElementById(`${prefix}${topicLinkId(closed ?? '')}`)?.focus();
    }
  }, [openId]);
  return useCallback((topicId: string) => {
    fromPath.current = topicId;
  }, []);
}

interface Message {
  kind: 'notice' | 'error';
  text: string;
  /** The topic that was open, or null: with another one open it says nothing. */
  topicId: string | null;
}

/** One subject: its topics, and the open topic beside them (Requirements 4.2, 4.4-4.9). */
export function SubjectDetail({
  data: { subject, subjects, rows, minutes, nextExam, today },
  topicId,
  actions,
}: {
  data: SubjectDetailData;
  topicId: string | null;
  actions: SubjectActions;
}) {
  const [form, setForm] = useState<'subject' | 'topic' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Topic | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const open = rows.find(({ topic }) => topic.id === topicId) ?? null;
  const openId = open?.topic.id ?? null;
  const openedFromPath = useTopicFocus(openId);

  // Coming back to a topic must not bring its old message back.
  useEffect(() => {
    setMessage((current) => (current?.topicId === openId ? current : null));
  }, [openId]);
  const shown = message?.topicId === openId ? message : null;
  const notice = shown?.kind === 'notice' ? shown.text : null;
  const topicError = shown?.kind === 'error' ? shown.text : null;

  const setNotice = (text: string, topicId = openId) =>
    setMessage({ kind: 'notice', text, topicId });
  const setTopicError = (text: string) =>
    setMessage({ kind: 'error', text, topicId: openId });
  const clearMessages = () => setMessage(null);

  async function confirmDelete(topic: Topic) {
    clearMessages();
    const address = window.location.href;
    try {
      await actions.removeTopic(topic.id).catch((err: unknown) => {
        // Another tab was faster.
        if (!(err instanceof RepositoryError && err.code === 'NOT_FOUND')) throw err;
      });
      // Unless the user went elsewhere meanwhile.
      if (window.location.href === address) openFragment(subject.id);
      setNotice(`Deleted topic "${topic.name}".`, null);
    } catch (err) {
      setTopicError(userMessage(err, 'The topic could not be deleted.'));
    }
    // Last, so that the topic is gone when the dialog hands focus back.
    setDeleteTarget(null);
  }

  async function setCheckpoint(topicId: string, key: CheckpointKey, done: boolean) {
    // A notice stays: without it the table would move up under the pointer.
    setMessage((current) => (current?.kind === 'error' ? null : current));
    try {
      await actions.setCheckpoint(topicId, key, done);
    } catch (err) {
      setTopicError(userMessage(err, 'The checkpoint could not be saved.'));
    }
  }

  const { done, possible } = tallyCheckpoints(rows);
  const summary = [
    `${formatMinutes(minutes)} studied`,
    possible > 0 && `${done} of ${possible} checkpoints done`,
    nextExam && `${nextExam.title} ${countdown(nextExam.examDateLocal, today)}`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <SubjectPills subjects={subjects} currentId={subject.id} />

      <div
        className={
          open
            ? // Not `items-start`: the topic needs the height of the list to stay in view.
              'gap-5 xl:grid xl:grid-cols-[minmax(0,1fr)_19rem]'
            : undefined
        }
      >
        {/* On a phone the open topic takes the place of the list. */}
        <div className={`min-w-0 flex-col gap-5 ${open ? 'hidden xl:flex' : 'flex'}`}>
          {form === 'subject' ? (
            <div className={`${CARD} p-5`}>
              <h1 className="sr-only">{subject.name}</h1>
              <SubjectForm
                title={`Edit subject ${subject.name}`}
                nameLabel="Subject name"
                submitLabel="Save changes"
                automaticColor={automaticColor(subjects, subject.id)}
                initial={subject}
                returnFocusTo={EDIT_SUBJECT_ID}
                failureMessage="The subject could not be updated."
                onSave={async (input) => {
                  clearMessages();
                  await actions.updateSubject(input);
                  setForm(null);
                  setNotice(`Saved subject "${input.name.trim()}".`);
                }}
                onCancel={() => setForm(null)}
              />
            </div>
          ) : (
            <PageHeader
              id={SUBJECT_HEADING_ID}
              title={
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 rounded forced-color-adjust-none"
                    style={{ background: subjectColors(subjects).get(subject.id) }}
                  />
                  <span className="min-w-0">{subject.name}</span>
                </span>
              }
              description={`${summary.join(', ')}.`}
              actions={
                form === null && (
                  <>
                    <button
                      type="button"
                      id={EDIT_SUBJECT_ID}
                      onClick={() => setForm('subject')}
                      className={buttonClass('secondary')}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit subject
                    </button>
                    <button
                      type="button"
                      id={ADD_TOPIC_ID}
                      onClick={() => setForm('topic')}
                      className={buttonClass(rows.length > 0 ? 'secondary' : 'primary')}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add topic
                    </button>
                  </>
                )
              }
            />
          )}

          {form === 'topic' && (
            <div className={`${CARD} p-5`}>
              <TopicForm
                title="Add topic"
                nameLabel="New topic name"
                noteLabel="New topic notes (optional)"
                submitLabel="Add topic"
                subjects={[subject]}
                returnFocusTo={ADD_TOPIC_ID}
                failureMessage="The topic could not be added."
                onSave={async (input) => {
                  clearMessages();
                  await actions.addTopic(input);
                  setForm(null);
                  setNotice(`Added topic "${input.name.trim()}".`);
                }}
                onCancel={() => setForm(null)}
              />
            </div>
          )}

          <Notice message={open ? null : notice} />
          <FloatingError message={open ? null : topicError} onDismiss={clearMessages} />

          {rows.length > 0 && (
            <SubjectPath
              rows={rows}
              openId={openId}
              onOpen={openedFromPath}
              hideStart={open !== null || form !== null}
            />
          )}
          {rows.length > 0 ? (
            <div className={`overflow-hidden ${CARD}`}>
              <TopicTable
                caption={`Topics in ${subject.name}`}
                rows={inPathOrder(rows)}
                today={today}
                selected={{ topicId: openId }}
                onToggle={setCheckpoint}
                showTime={!open}
              />
            </div>
          ) : (
            form !== 'topic' && (
              <p
                className={`px-6 py-12 text-center text-sm text-muted-foreground ${CARD}`}
              >
                No topics yet. Add your first topic to track its checkpoints.
              </p>
            )
          )}
        </div>

        {open && (
          <div>
            {/* Stays in view beside the list; long notes scroll inside it. */}
            <div className="flex flex-col gap-3 xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)]">
              {/* The heading with the subject is hidden together with the list. */}
              <h1 className="sr-only xl:hidden">{subject.name}</h1>
              {/* Another topic is another form. */}
              <TopicPanel
                key={open.topic.id}
                row={open}
                today={today}
                error={topicError}
                mainButton={form === null}
                onClose={() => {
                  clearMessages();
                  openFragment(subject.id);
                }}
                onToggle={(key, done) => setCheckpoint(open.topic.id, key, done)}
                onSave={async (input) => {
                  clearMessages();
                  await actions.updateTopic(open.topic.id, {
                    name: input.name,
                    note: input.note,
                  });
                  setNotice(`Saved topic "${input.name.trim()}".`);
                }}
                onDelete={() => setDeleteTarget(open.topic)}
              />
              <Notice message={notice} />
            </div>
          </div>
        )}
      </div>

      {deleteTarget && (
        <ConfirmDialog
          open={true}
          title={`Delete topic "${deleteTarget.name}"?`}
          message="This will remove the topic. Study sessions linked to it will keep their historical record with a snapshot of the topic name."
          confirmLabel="Delete"
          onConfirm={() => confirmDelete(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
          dangerous
        />
      )}
    </div>
  );
}
