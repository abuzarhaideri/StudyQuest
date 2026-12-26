'use client';

import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/**
 * What follows `#` in the address; null while prerendering. Ids of private records are
 * passed this way, because browsers never send the fragment to a server.
 */
export function useFragment(): string | null {
  // Subscribed, because Next may update the address only after the first render.
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null,
  );
}

/**
 * Changes only the fragment, as a new step in the browser history. Through pushState and
 * not a plain `#` link: Next ignores the Back button on steps it does not know.
 * Opening what is already open adds no step.
 */
export function openFragment(fragment: string): void {
  if (window.location.hash === `#${fragment}`) return;
  window.history.pushState(null, '', `#${fragment}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Not a click that asks for a new tab or window, which the browser handles itself. */
export function isPlainClick(event: React.MouseEvent): boolean {
  return !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
}
