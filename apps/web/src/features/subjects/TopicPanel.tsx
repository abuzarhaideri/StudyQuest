'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Play, X } from 'lucide-react';
import { CARD } from '@/components/ui/Card';
import { buttonClass } from '@/components/ui/buttonStyles';
import { formatMinutes, formatRecentDay } from '@/lib/calculations/format';
import type { TopicRow } from '@/lib/calculations/topicSheet';
import { CHECKPOINT_KEYS, type CheckpointKey } from '@/lib/db/schema';
import { CHECKPOINT_LABELS } from './checkpoints/labels';
import { TopicForm, type TopicFormInput } from './TopicForm';
import { toFragment } from './topicAddress';

const EDIT_BUTTON_ID = 'edit-topic';
export const TOPIC_HEADING_ID = 'open-topic';

/**
 * Changes typed but neither saved nor cancelled, by topic id. Opening another topic
 * closes the form; coming back shows it again as it was.
 */
const drafts = new Map<string, { name: string; note: string }>();

function timeSummary({ minutes, lastDay }: TopicRow, today: string): string {
  if (lastDay === null) return 'Not studied yet';
  const day = formatRecentDay(lastDay, today);
  // "Today" and "Yesterday" are in the middle of a sentence here, dates are not.
  const when = /^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day;
  return `${formatMinutes(minutes)}, last studied ${when}`;
}

/** The open topic: checkpoints, notes and what can be done with it (4.5, 4.6, 4.9). */
export function TopicPanel({
  row,
  today,
  error,
  mainButton,
  onClose,
  onToggle,
  onSave,
  onDelete,
}: {
  row: TopicRow;
  today: string;
  error: string | null;
  /** Off while a form beside it has the main button. */
  mainButton: boolean;
  onClose: () => void;
  onToggle: (key: CheckpointKey, done: boolean) => Promise<void>;
  onSave: (input: TopicFormInput) => Promise<void>;
  onDelete: () => void;
}) {
  const { topic, subject } = row;
  const [editing, setEditing] = useState(() => drafts.has(topic.id));
  /** Shown at once; the stored value follows, or comes back if saving failed. */
  const [unsaved, setUnsaved] = useState<Partial<Record<CheckpointKey, boolean>>>({});

  async function toggle(key: CheckpointKey, done: boolean) {
    setUnsaved((current) => ({ ...current, [key]: done }));
    await onToggle(key, done);
    // Unless it was changed again meanwhile.
    setUnsaved((current) =>
      current[key] === done ? { ...current, [key]: undefined } : current,
    );
  }

  function closeForm() {
    drafts.delete(topic.id);
    setEditing(false);
  }

  return (
    <section
      aria-labelledby={TOPIC_HEADING_ID}
      className={`p-5 xl:relative xl:min-h-0 xl:overflow-y-auto ${CARD}`}
    >
      <div className="flex items-start gap-3">
        <h2
          id={TOPIC_HEADING_ID}
          tabIndex={-1}
          className="min-w-0 flex-1 text-lg font-semibold [overflow-wrap:anywhere] focus:outline-none"
        >
          {topic.name}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className={`-mr-2 -mt-1.5 shrink-0 xl:!px-2 ${buttonClass('quiet')}`}
        >
          <ArrowLeft className="h-4 w-4 xl:hidden" aria-hidden="true" />
          <span className="xl:sr-only">All topics</span>
          <X className="hidden h-5 w-5 xl:block" aria-hidden="true" />
        </button>
      </div>
      <p className="text-sm text-muted-foreground">{timeSummary(row, today)}</p>

      <fieldset className="mt-3">
        <legend className="sr-only">Checkpoints</legend>
        {CHECKPOINT_KEYS.map((key) => (
          <label
            key={key}
            className="flex min-h-11 w-fit lg:min-h-9 cursor-pointer items-center gap-3 pr-3"
          >
            <input
              type="checkbox"
              checked={unsaved[key] ?? topic.checkpoints[key]}
              onChange={(event) => void toggle(key, event.target.checked)}
              className="h-5 w-5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            />
            {CHECKPOINT_LABELS[key]}
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}

      {editing ? (
        <div className="mt-4">
          <TopicForm
            title={`Edit topic ${topic.name}`}
            nameLabel="Topic name"
            noteLabel="Topic notes (optional)"
            level={3}
            submitLabel="Save changes"
            subjects={[subject]}
            initial={drafts.get(topic.id) ?? { name: topic.name, note: topic.note ?? '' }}
            onDraft={(draft) => drafts.set(topic.id, draft)}
            returnFocusTo={EDIT_BUTTON_ID}
            failureMessage="The topic could not be updated."
            onSave={async (input) => {
              await onSave(input);
              closeForm();
            }}
            onCancel={closeForm}
          />
        </div>
      ) : (
        <>
          {topic.note && (
            <>
              <h3 className="mt-4 text-sm font-semibold">Notes</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
                {topic.note}
              </p>
            </>
          )}
          <Link
            href={`/focus#${toFragment({ subjectId: subject.id, topicId: topic.id })}`}
            className={`${buttonClass(mainButton ? 'primary' : 'secondary')} mt-5 w-full`}
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Study this topic
          </Link>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              id={EDIT_BUTTON_ID}
              onClick={() => setEditing(true)}
              aria-label={`Edit topic ${topic.name}`}
              className={buttonClass('secondary')}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label={`Delete topic ${topic.name}`}
              className={buttonClass('warning')}
            >
              Delete
            </button>
          </div>
        </>
      )}
    </section>
  );
}
