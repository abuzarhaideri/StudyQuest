'use client';

import { useId, useState } from 'react';
import { userMessage } from '@/lib/db/errors';
import type { Subject } from '@/lib/db/schema';
import { buttonClass } from '@/components/ui/buttonStyles';
import { BusyButton } from '@/components/ui/BusyButton';
import { FIELD, FIELD_ERROR, FIELD_LABEL } from '@/components/ui/fieldStyles';
import { useReturnFocus } from '@/hooks/useReturnFocus';

export interface TopicFormInput {
  subjectId: string;
  name: string;
  note: string;
}

interface TopicFormProps {
  /** Names the form for screen readers, for example with the topic it changes. */
  title: string;
  /** Rank of the visible heading. */
  level?: 2 | 3;
  nameLabel: string;
  noteLabel: string;
  submitLabel: string;
  initial?: { name: string; note: string };
  /** Subjects to choose from, the first one preselected; one subject shows no choice. */
  subjects: readonly Subject[];
  /** Id of the button that opened the form. */
  returnFocusTo: string;
  failureMessage: string;
  /** Called with what was typed so far, for forms that can close without a decision. */
  onDraft?: (draft: { name: string; note: string }) => void;
  onSave: (input: TopicFormInput) => Promise<void>;
  onCancel: () => void;
}

/** Name and notes of a new or existing topic (4.4, 4.9). Unmount it to close. */
export function TopicForm({
  title,
  level = 2,
  nameLabel,
  noteLabel,
  submitLabel,
  initial,
  subjects,
  returnFocusTo,
  failureMessage,
  onDraft,
  onSave,
  onCancel,
}: TopicFormProps) {
  const id = useId();
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useReturnFocus(returnFocusTo);
  const Heading = level === 2 ? 'h2' : 'h3';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('Topic name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ subjectId, name, note });
    } catch (err) {
      setError(userMessage(err, failureMessage));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label={title} className="space-y-4">
      <Heading className="text-lg font-semibold">
        {initial ? 'Edit topic' : 'New topic'}
      </Heading>
      <div>
        <label htmlFor={`${id}-name`} className={FIELD_LABEL}>
          {nameLabel}
        </label>
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            onDraft?.({ name: e.target.value, note });
          }}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          autoFocus
          className={FIELD}
        />
        {error && (
          <p id={`${id}-error`} role="alert" className={FIELD_ERROR}>
            {error}
          </p>
        )}
      </div>
      {subjects.length > 1 && (
        <div>
          <label htmlFor={`${id}-subject`} className={FIELD_LABEL}>
            Subject
          </label>
          <select
            id={`${id}-subject`}
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className={FIELD}
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <label htmlFor={`${id}-note`} className={FIELD_LABEL}>
          {noteLabel}
        </label>
        <textarea
          id={`${id}-note`}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            onDraft?.({ name, note: e.target.value });
          }}
          rows={2}
          className={FIELD}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={saving}>
          {submitLabel}
        </BusyButton>
        <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
