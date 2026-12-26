import { Loader2 } from 'lucide-react';
import { buttonClass, type ButtonVariant } from '@/components/ui/buttonStyles';

interface BusyButtonProps extends React.ComponentProps<'button'> {
  busy: boolean;
  variant?: ButtonVariant;
}

/** Stays focusable while busy: a disabled button would drop keyboard focus. */
export function BusyButton({
  busy,
  variant = 'primary',
  type = 'button',
  className = '',
  onClick,
  children,
  ...rest
}: BusyButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.(event);
      }}
      className={`${buttonClass(variant)} aria-disabled:cursor-wait aria-disabled:opacity-60 ${className}`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
