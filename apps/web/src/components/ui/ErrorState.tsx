'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import { buttonClass } from './buttonStyles';
import { CARD } from './Card';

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
    <div role="alert" className={`${CARD} px-6 py-12 text-center`}>
      <span
        aria-hidden="true"
        className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-danger-surface text-danger"
      >
        <AlertCircle className="h-5 w-5" />
      </span>
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
      {(onRetry || actions) && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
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
