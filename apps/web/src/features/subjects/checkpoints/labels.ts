import type { CheckpointKey } from '@/lib/db/schema';

export const CHECKPOINT_LABELS: Record<CheckpointKey, string> = {
  earlyBird: 'Early-bird',
  intermediate: 'Intermediate',
  revisionDone: 'Revision done',
  pro: 'Pro',
};
