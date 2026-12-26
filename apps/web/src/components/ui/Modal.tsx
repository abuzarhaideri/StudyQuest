'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  /** Id of the element that names the dialog. */
  labelledBy: string;
  describedBy?: string;
  /** Escape or a click outside. Ignored while `busy`. */
  onClose: () => void;
  busy?: boolean;
  /** Receives focus on open; otherwise the first focusable element does. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: React.ReactNode;
}

/**
 * Modal dialog; mount it to open, unmount it to close. The native element makes the
 * rest of the page inert. Focus returns to where it was, or to the main content when
 * that element is gone (for example the row that was just deleted).
 */
export function Modal({
  labelledBy,
  describedBy,
  onClose,
  busy = false,
  initialFocusRef,
  className = '',
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    initialFocusRef?.current?.focus();
    return () => {
      dialog.close();
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active && active !== document.body) return;
        const target =
          opener instanceof HTMLElement && opener !== document.body && opener.isConnected
            ? opener
            : document.getElementById('main-content');
        target?.focus({ preventScroll: true });
      });
    };
  }, [initialFocusRef]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  function keepFocusInside(event: React.KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const items = event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const edge = event.shiftKey ? items[0] : items[items.length - 1];
    if (
      document.activeElement === edge ||
      !event.currentTarget.contains(document.activeElement)
    ) {
      event.preventDefault();
      (event.shiftKey ? items[items.length - 1] : items[0]).focus();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-busy={busy || undefined}
      onKeyDown={(event) => {
        // The browser can close a dialog on a second Escape even if cancel is prevented.
        if (event.key === 'Escape') {
          event.preventDefault();
          if (!busy) onClose();
        }
        keepFocusInside(event);
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className={`border border-border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/50 ${className}`}
    >
      {children}
    </dialog>
  );
}
