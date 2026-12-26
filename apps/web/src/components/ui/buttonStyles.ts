export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'warning' | 'danger';

const RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const OFFSET_RING = `${RING} focus-visible:ring-offset-2 focus-visible:ring-offset-background`;

const BASE = `inline-flex items-center justify-center gap-2 rounded-md border font-medium transition-colors ${OFFSET_RING} disabled:cursor-not-allowed disabled:opacity-60`;

const VARIANTS: Record<ButtonVariant, string> = {
  // Darker, not paler: white on it must stay readable in the light theme too.
  primary:
    'border-transparent bg-primary text-primary-foreground hover:bg-[color-mix(in_srgb,var(--color-primary)_88%,black)]',
  secondary: 'border-border bg-muted/50 text-foreground hover:bg-muted',
  /** Beside a button that matters more. */
  quiet: 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground',
  /** Opens a dialog that asks first; `danger` is the button in that dialog. */
  warning: 'border-border bg-muted/50 text-danger hover:bg-danger-surface',
  danger: 'border-transparent bg-red-700 text-white hover:bg-red-800',
};

/** Compact with a mouse, at least 44 pixels high on phones and tablets. */
const SIZES = {
  normal: 'min-h-11 px-4 py-2 text-sm lg:min-h-8 lg:px-3',
  large: 'min-h-12 px-6 py-2 text-base',
};

/** Classes for buttons and for links that look like buttons. */
export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: keyof typeof SIZES = 'normal',
): string {
  return `${BASE} ${SIZES[size]} ${VARIANTS[variant]}`;
}

const ICON_BASE = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors ${RING} disabled:opacity-60 lg:h-8 lg:w-8`;

/** Square buttons with only an icon; they need an `aria-label`. */
export const ICON_BUTTON = `${ICON_BASE} hover:bg-muted hover:text-foreground`;
export const ICON_BUTTON_DANGER = `${ICON_BASE} hover:bg-danger-surface hover:text-danger`;

/** Filters and ranges. */
export function pillClass(selected: boolean): string {
  return `inline-flex min-h-11 min-w-11 max-w-full items-center justify-center rounded-md border px-3 text-sm transition-colors lg:min-h-8 lg:min-w-0 ${OFFSET_RING} ${
    selected
      ? 'border-primary/50 bg-highlight font-medium text-accent forced-colors:border-2'
      : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground'
  }`;
}

/** Links inside text and quiet actions beside it. */
export const TEXT_LINK = `rounded font-medium text-foreground underline decoration-input-border underline-offset-4 hover:text-accent hover:decoration-current ${RING}`;
