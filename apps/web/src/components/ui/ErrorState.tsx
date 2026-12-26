'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import { buttonClass } from './buttonStyles';

interface ErrorStateProps {
  title?: string;
  /** What went wrong and what the user can do about it. */
  message: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  /** Extra buttons or links next to Retry. */
  actions?: React.ReactNode;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  actions,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-border bg-card px-6 py-10 text-center shadow-sm"
    >
      <AlertCircle className="mx-auto mb-3 h-10 w-10 text-danger" aria-hidden="true" />
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
      {(onRetry || actions) && (
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {onRetry && (
            <button type="button" onClick={onRetry} className={buttonClass()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {retryLabel}
            </button>
          )}
          {actions}
        </div>
      )}
    </div>
  );
}
