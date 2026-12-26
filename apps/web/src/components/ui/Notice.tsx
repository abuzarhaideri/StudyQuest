'use client';

import { useEffect, useRef } from 'react';

/**
 * Says that an action worked. Always rendered, because screen readers only announce
 * changes inside a region that exists. It takes over focus when the button that was
 * used has disappeared, for example with the row it removed.
 */
export function Notice({ message }: { message: string | null }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!message) return;
    // A closing dialog hands focus back one frame later.
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active.id === 'main-content') {
        ref.current?.focus();
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      className={`break-words text-sm text-success focus:outline-none ${message ? '' : 'sr-only'}`}
    >
      {message}
    </p>
  );
}
