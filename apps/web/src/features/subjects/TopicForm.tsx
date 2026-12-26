'use client';

import { useId, useState } from 'react';
import { userMessage } from '@/lib/db/errors';
import { buttonClass } from '@/components/ui/buttonStyles';
import { BusyButton } from '@/components/ui/BusyButton';
import { useReturnFocus } from '@/hooks/useReturnFocus';

const LABEL = 'mb-1 block text-sm font-medium text-foreground';
const INPUT =
  'w-full rounded-lg border border-input-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

interface TopicFormProps {
  /** Names the form for screen readers. */
  title: string;
  nameLabel: string;
  noteLabel: string;
  submitLabel: string;
  initial?: { name: string; note: string };
  /** Id of the button that opened the form. */
  returnFocusTo: string;
  failureMessage: string;
  onSave: (input: { name: string; note: string }) => Promise<void>;
  onCancel: () => void;
}

/** Name and notes of a new or existing topic (4.4, 4.9). Unmount it to close. */
export function TopicForm({
  title,
  nameLabel,
  noteLabel,
  submitLabel,
  initial = { name: '', note: '' },
  returnFocusTo,
  failureMessage,
  onSave,
  onCancel,
}: TopicFormProps) {
  const id = useId();
  const [name, setName] = useState(initial.name);
  const [note, setNote] = useState(initial.note);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useReturnFocus(returnFocusTo);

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
      await onSave({ name, note });
    } catch (err) {
      setError(userMessage(err, failureMessage));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label={title} className="space-y-3">
      <div>
        <label htmlFor={`${id}-name`} className={LABEL}>
          {nameLabel}
        </label>
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          autoFocus
          className={INPUT}
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-note`} className={LABEL}>
          {noteLabel}
        </label>
        <textarea
          id={`${id}-note`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className={INPUT}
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
