'use client';

import { useState } from 'react';
import { useServiceWorker } from '@/lib/pwa/useServiceWorker';
import { useTimerStatus } from '@/lib/pwa/useTimerStatus';
import { buttonClass } from '@/components/ui/buttonStyles';

/** Offers a new version once it is downloaded, but not while a focus timer runs. */
export function UpdatePrompt() {
  const { updateReady, applyUpdate } = useServiceWorker();
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const offered = updateReady && !dismissed;
  const timer = useTimerStatus(offered);

  if (!offered || timer === null || timer === 'running') return null;

  function update() {
    setUpdating(true);
    applyUpdate();
  }

  return (
    <section
      aria-label="App update"
      className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-sm rounded-lg border border-border bg-card p-4 shadow-xl lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-96"
    >
      <div role="status">
        <p className="text-sm font-semibold text-foreground">Update available</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Reload to use the new version of StudyQuest. Your saved data stays as it is.
        </p>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={update}
          disabled={updating}
          className={buttonClass('primary')}
        >
          {updating ? 'Updating…' : 'Reload'}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          disabled={updating}
          className={buttonClass('secondary')}
        >
          Later
        </button>
      </div>
    </section>
  );
}
