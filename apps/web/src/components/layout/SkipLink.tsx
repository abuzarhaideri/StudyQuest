'use client';

import { isPlainClick } from '@/hooks/useFragment';

/**
 * Moves focus itself instead of following its `#` address, because pages keep the open
 * subject or topic there. The address still works before the script has loaded.
 */
export function SkipLink({ targetId }: { targetId: string }) {
  return (
    <a
      href={`#${targetId}`}
      onClick={(event) => {
        const target = document.getElementById(targetId);
        if (!target || !isPlainClick(event)) return;
        event.preventDefault();
        target.scrollIntoView();
        target.focus({ preventScroll: true });
      }}
      className="sr-only z-50 rounded-lg bg-primary text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:px-4 focus:py-2"
    >
      Skip to main content
    </a>
  );
}
