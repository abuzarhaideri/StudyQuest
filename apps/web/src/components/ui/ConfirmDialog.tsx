'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { buttonClass } from './buttonStyles';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** While a returned promise is pending the dialog is busy and cannot be closed. */
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  /** Styles the action as destructive and puts initial focus on Cancel. */
  dangerous?: boolean;
  /** Busy state controlled by the caller, in addition to the promise. */
  busy?: boolean;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  return props.open ? <OpenConfirmDialog {...props} /> : null;
}

function OpenConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  dangerous = false,
  busy: busyProp = false,
}: ConfirmDialogProps) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);
  const busy = pending || busyProp;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function confirm() {
    if (busy) return;
    setPending(true);
    try {
      await onConfirm();
    } finally {
      if (mounted.current) setPending(false);
    }
  }

  return (
    <Modal
      labelledBy={`${id}-title`}
      describedBy={`${id}-message`}
      onClose={onCancel}
      busy={busy}
      initialFocusRef={dangerous ? cancelRef : confirmRef}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="min-w-0 break-words text-base font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
            className="-mr-2 -mt-2 shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div id={`${id}-message`} className="mt-2 text-sm text-muted-foreground">
          {message}
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={buttonClass('secondary')}
          >
            {cancelLabel}
          </button>
          {/* aria-disabled, not disabled: a disabled button would drop focus. */}
          <button
            ref={confirmRef}
            type="button"
            onClick={() => void confirm()}
            aria-disabled={busy || undefined}
            className={`${buttonClass(dangerous ? 'danger' : 'primary')} aria-disabled:cursor-wait aria-disabled:opacity-60`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
