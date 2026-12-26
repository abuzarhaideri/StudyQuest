'use client';

import Link from 'next/link';
import { RefreshCw, WifiOff } from 'lucide-react';
import { buttonClass } from '@/components/ui/buttonStyles';

export function OfflineView() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <WifiOff className="mx-auto mb-4 h-12 w-12 text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-bold text-foreground">This page needs a connection</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        It isn&apos;t stored on this device. Your dashboard, sessions, subjects, focus
        timer, exams and analytics all work offline.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={buttonClass('primary')}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Try again
        </button>
        <Link href="/" className={buttonClass('secondary')}>
          Go to your dashboard
        </Link>
      </div>
    </div>
  );
}
