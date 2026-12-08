'use client';

/**
 * CheckpointToggles — four independent named checkpoint buttons per topic.
 *
 * Requirements 4.5, 4.6, 4.8.
 *
 * Each button is aria-pressed and keyboard-accessible. Clicking calls the
 * supplied onToggle handler (which should call toggleCheckpoint from the
 * topics repo). No button affects any other — independence is enforced at
 * the repository level (toggleCheckpoint) and enforced by Property 10.
 */

import { Check } from 'lucide-react';
import type { CheckpointKey, Checkpoints } from '@/lib/db/schema';

/** Human-readable labels matching the four product checkpoint names. */
export const CHECKPOINT_LABELS: Record<CheckpointKey, string> = {
  earlyBird: 'Early-bird',
  intermediate: 'Intermediate',
  revisionDone: 'Revision done',
  pro: 'Pro',
};

/** Stable display order for the four keys. */
export const CHECKPOINT_ORDER: readonly CheckpointKey[] = [
  'earlyBird',
  'intermediate',
  'revisionDone',
  'pro',
];

interface CheckpointTogglesProps {
  topicId: string;
  checkpoints: Checkpoints;
  /**
   * Called when the user toggles a checkpoint.
   * The parent is responsible for calling the repo and refreshing state.
   */
  onToggle: (topicId: string, key: CheckpointKey) => void;
}

/**
 * Renders four independent toggle buttons — one per checkpoint.
 * Each reflects the current checked state via aria-pressed.
 */
export function CheckpointToggles({
  topicId,
  checkpoints,
  onToggle,
}: CheckpointTogglesProps) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="group"
      aria-label="Topic checkpoints"
    >
      {CHECKPOINT_ORDER.map((key) => {
        const checked = checkpoints[key];
        return (
          <button
            key={key}
            type="button"
            onClick={() => onToggle(topicId, key)}
            aria-pressed={checked}
            aria-label={`${CHECKPOINT_LABELS[key]} ${checked ? 'done' : 'not done'}`}
            className={[
              'rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
              'focus:outline-none focus:ring-2 focus:ring-primary',
              checked
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground',
            ].join(' ')}
          >
            {checked && (
              <Check
                className="mr-1 inline h-3 w-3"
                aria-hidden="true"
              />
            )}
            {CHECKPOINT_LABELS[key]}
          </button>
        );
      })}
    </div>
  );
}
