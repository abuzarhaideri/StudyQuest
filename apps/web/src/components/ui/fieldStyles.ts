export const FIELD_LABEL = 'mb-2 block text-sm font-medium text-foreground';

/** Text fields and selects. 16 pixels on phones, where Safari zooms in on less. */
export const FIELD =
  'min-h-11 w-full min-w-0 rounded-md border border-input-border bg-background px-3 py-2 text-base text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-8 lg:text-sm';

/**
 * For a label drawn as the control around its hidden radio button. The outline is for
 * contrast themes, which drop the ring.
 */
export const RADIO_FOCUS =
  'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary forced-colors:has-[:focus-visible]:outline forced-colors:has-[:focus-visible]:outline-2 forced-colors:has-[:focus-visible]:outline-offset-2';

export const FIELD_ERROR = 'mt-1 text-sm text-danger';
