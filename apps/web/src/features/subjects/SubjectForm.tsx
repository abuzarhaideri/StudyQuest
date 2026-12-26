'use client';

import { useId, useState } from 'react';
import { userMessage } from '@/lib/db/errors';
import type { SubjectInput } from '@/lib/db/subjects';
import { buttonClass } from '@/components/ui/buttonStyles';
import { BusyButton } from '@/components/ui/BusyButton';
import { FIELD, FIELD_ERROR, FIELD_LABEL } from '@/components/ui/fieldStyles';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ColorPicker } from './ColorPicker';

interface SubjectFormProps {
  /** Names the form for screen readers, for example with the subject it changes. */
  title: string;
  /** Rank of the visible heading. */
  level?: 2 | 3;
  nameLabel: string;
  submitLabel: string;
  /** What the subject looks like without a color of its own. */
  automaticColor: string;
  initial?: { name: string; color: string | null };
  /** Id of the button that opened the form. */
  returnFocusTo: string;
  failureMessage: string;
  onSave: (input: SubjectInput) => Promise<void>;
  onCancel: () => void;
}

/** Name and color of a new or existing subject (4.1, 4.2). Unmount it to close. */
export function SubjectForm({
  title,
  level = 2,
  nameLabel,
  submitLabel,
  automaticColor,
  initial,
  returnFocusTo,
  failureMessage,
  onSave,
  onCancel,
}: SubjectFormProps) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useReturnFocus(returnFocusTo);
  const Heading = level === 2 ? 'h2' : 'h3';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('Subject name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ name, color });
    } catch (err) {
      setError(userMessage(err, failureMessage));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label={title} className="space-y-4">
      <Heading className="text-lg font-semibold">
        {initial ? 'Edit subject' : 'New subject'}
      </Heading>
      <div>
        <label htmlFor={`${id}-name`} className={FIELD_LABEL}>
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
          className={FIELD}
        />
        {error && (
          <p id={`${id}-error`} role="alert" className={FIELD_ERROR}>
            {error}
          </p>
        )}
      </div>
      <ColorPicker
        name={`${id}-color`}
        value={color}
        automatic={automaticColor}
        onChange={setColor}
      />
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
