'use client';

import { useId, useState } from 'react';
import { Check, X } from 'lucide-react';
import { userMessage } from '@/lib/db/errors';
import { useReturnFocus } from '@/hooks/useReturnFocus';

interface SubjectNameFormProps {
  initialName: string;
  /** Id of the button that opened the form. */
  returnFocusTo: string;
  onSave: (name: string) => Promise<void>;
  onCancel: () => void;
}

/** Renames the subject in place of the page heading (4.2). Unmount it to close. */
export function SubjectNameForm({
  initialName,
  returnFocusTo,
  onSave,
  onCancel,
}: SubjectNameFormProps) {
  const id = useId();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useReturnFocus(returnFocusTo);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(name);
    } catch (err) {
      setError(userMessage(err, 'The name could not be updated.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="min-w-0 flex-1">
      <label
        htmlFor={`${id}-name`}
        className="mb-1 block text-sm font-medium text-foreground"
      >
        Subject name
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-w-0 flex-1 rounded-lg border border-input-border bg-background px-3 py-1.5 text-lg font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {/* aria-disabled, not disabled: a disabled button would drop focus. */}
        <button
          type="submit"
          aria-disabled={saving || undefined}
          aria-label="Save subject name"
          className="rounded p-1.5 text-primary hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors aria-disabled:cursor-wait aria-disabled:opacity-60"
        >
          <Check className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel editing"
          className="rounded p-1.5 text-muted-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
