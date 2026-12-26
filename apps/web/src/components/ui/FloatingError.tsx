'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { ICON_BUTTON } from './buttonStyles';

/**
 * Says at the edge of the window what went wrong, for controls inside long lists: there it
 * is in view wherever the list is scrolled to, and pushes nothing away under the pointer.
 */
export function FloatingError({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss: () => void;
}) {
  const before = useRef<Element | null>(null);
  useEffect(() => {
    if (message !== null) before.current = document.activeElement;
  }, [message]);
  if (message === null) return null;
  return (
    <div className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-2 rounded-lg border border-danger bg-danger-surface py-1 pl-4 pr-1 text-sm text-danger lg:bottom-6">
      <p role="alert" className="min-w-0 flex-1 py-2">
        {message}
      </p>
      <button
        type="button"
        onClick={() => {
          // Back to the control that failed: this button is about to go.
          if (before.current instanceof HTMLElement) before.current.focus();
          onDismiss();
        }}
        aria-label="Dismiss message"
        className={ICON_BUTTON}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
