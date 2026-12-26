'use client';

import { useId, useState } from 'react';
import { userMessage } from '@/lib/db/errors';
import type { SubjectInput } from '@/lib/db/subjects';
import { buttonClass } from '@/components/ui/buttonStyles';
import { BusyButton } from '@/components/ui/BusyButton';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { ColorPicker } from './ColorPicker';

interface SubjectFormProps {
  /** Names the form for screen readers. */
  title: string;
  nameLabel: string;
  submitLabel: string;
  cancelLabel: string;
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
  nameLabel,
  submitLabel,
  cancelLabel,
  initial = { name: '', color: null },
  returnFocusTo,
  failureMessage,
  onSave,
  onCancel,
}: SubjectFormProps) {
  const id = useId();
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useReturnFocus(returnFocusTo);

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
    <form onSubmit={handleSubmit} aria-label={title} className="space-y-3 px-4 py-3">
      <div>
        <label
          htmlFor={`${id}-name`}
          className="mb-1 block text-sm font-medium text-foreground"
        >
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
          className="w-full rounded-lg border border-input-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {error && (
          <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
            {error}
          </p>
        )}
      </div>
      <ColorPicker name={`${id}-color`} value={color} onChange={setColor} />
      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={saving}>
          {submitLabel}
        </BusyButton>
        <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
          {cancelLabel}
        </button>
      </div>
    </form>
  );
}
