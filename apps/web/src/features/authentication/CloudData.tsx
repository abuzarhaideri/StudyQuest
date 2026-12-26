'use client';

import { apiErrorMessage } from '@/lib/api';
import type { CloudQuery } from '@/lib/api/useCloudQuery';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';

/** Loading, failed and loaded states of a cloud query. */
export function CloudData<T>({
  query,
  loadingLabel,
  children,
}: {
  query: CloudQuery<T>;
  loadingLabel: string;
  children: (data: T) => React.ReactNode;
}) {
  const { data, error, reload } = query;
  if (data === null) {
    return error ? (
      <ErrorState
        title="This could not be loaded"
        message={apiErrorMessage(error)}
        onRetry={() => void reload()}
      />
    ) : (
      <LoadingSkeleton label={loadingLabel} />
    );
  }
  return (
    <>
      {error !== null && (
        <p role="alert" className="mb-4 text-sm text-danger">
          This may be out of date. {apiErrorMessage(error)}{' '}
          <button
            type="button"
            onClick={() => void reload()}
            className="rounded font-medium underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Reload
          </button>
        </p>
      )}
      {children(data)}
    </>
  );
}
