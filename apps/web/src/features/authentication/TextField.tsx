'use client';

import { useId, useState } from 'react';
import type { FieldProps } from './useCloudForm';

interface TextFieldProps extends FieldProps {
  label: string;
  hint?: string;
  type?: 'text' | 'password';
  autoComplete?: string;
  /** For names and codes, which phones must not capitalise or correct. */
  literal?: boolean;
  className?: string;
}

/** Labelled input with hint and error; password fields can be revealed. */
export function TextField({
  name,
  value,
  onChange,
  error,
  label,
  hint,
  type = 'text',
  autoComplete = 'off',
  literal = type === 'password',
  className = '',
}: TextFieldProps) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const describedBy =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={type === 'password' && !revealed ? 'password' : 'text'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          {...(literal && {
            autoCapitalize: 'none',
            autoCorrect: 'off',
            spellCheck: false,
          })}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy}
          className={`min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary sm:text-sm ${
            error ? 'border-danger' : 'border-input-border'
          } ${type === 'password' ? 'pr-16' : ''} ${className}`}
        />
        {type === 'password' && (
          <button
            type="button"
            onClick={() => setRevealed(!revealed)}
            aria-label={`${revealed ? 'Hide' : 'Show'} password`}
            className="absolute inset-y-0 right-0 rounded-lg px-3 text-sm font-medium text-primary focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary"
          >
            {revealed ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  );
}
