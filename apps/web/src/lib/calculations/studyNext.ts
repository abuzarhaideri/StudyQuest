/** Which topic to continue with (pure). */
import { CHECKPOINT_KEYS } from '../db/schema';
import type { TopicRow } from './topicSheet';

/**
 * The topic that waited longest among those with open checkpoints: first those of the
 * next exam's subject, then those never studied, then the one studied longest ago.
 * Null when every topic is finished.
 */
export function suggestTopic(
  rows: readonly TopicRow[],
  examSubjectId: string | null,
): TopicRow | null {
  const open = rows.filter(
    ({ checkpointsDone }) => checkpointsDone < CHECKPOINT_KEYS.length,
  );
  const later = ({ subject }: TopicRow) => (subject.id === examSubjectId ? 0 : 1);
  open.sort(
    (a, b) =>
      later(a) - later(b) ||
      (a.lastDay ?? '').localeCompare(b.lastDay ?? '') ||
      a.topic.createdAt.localeCompare(b.topic.createdAt) ||
      a.topic.id.localeCompare(b.topic.id),
  );
  return open[0] ?? null;
}
