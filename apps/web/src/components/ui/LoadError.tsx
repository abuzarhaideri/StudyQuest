import { AlertCircle } from 'lucide-react';

/** Says above the content that something could not be loaded. */
export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-center gap-2 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-danger"
    >
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      {message}
      <button
        type="button"
        onClick={onRetry}
        className="ml-auto rounded font-medium underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-danger"
      >
        Retry
      </button>
    </div>
  );
}
