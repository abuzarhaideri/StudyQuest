import { useEffect } from 'react';

/**
 * For a form that opens inside the page: when it closes, focus goes to the element with
 * this id (normally the button that opened it), or to the main content if there is
 * none. Found by id because that button is often rendered anew. Does nothing when
 * focus already is somewhere else.
 */
export function useReturnFocus(targetId: string): void {
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        const target =
          document.getElementById(targetId) ?? document.getElementById('main-content');
        target?.focus({ preventScroll: true });
      });
    },
    [targetId],
  );
}
