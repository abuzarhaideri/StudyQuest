'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ErrorState } from '@/components/ui/ErrorState';
import { buttonClass } from '@/components/ui/buttonStyles';

/** A missing script file means this tab runs a version that was replaced. */
function isOutdatedVersion(error: Error): boolean {
  return error.name === 'ChunkLoadError';
}

export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => containerRef.current?.focus(), []);

  const outdated = isOutdatedVersion(error);
  return (
    <div ref={containerRef} tabIndex={-1} className="focus:outline-none">
      <ErrorState
        title={outdated ? 'This page could not be loaded' : 'This page stopped working'}
        message={
          outdated
            ? 'StudyQuest may have been updated, or the connection dropped. Reload to continue.'
            : 'Your saved study data is not affected. Try again, or go back to your dashboard.'
        }
        onRetry={outdated ? () => window.location.reload() : reset}
        retryLabel={outdated ? 'Reload' : 'Try again'}
        actions={
          <Link href="/" className={buttonClass('secondary')}>
            Go to your dashboard
          </Link>
        }
      />
    </div>
  );
}
