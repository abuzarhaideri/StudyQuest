import {
  CHECKPOINT_KEYS,
  type CheckpointKey,
  type Subject,
  type Topic,
} from '../db/schema';

/** Share of topics (0-1) that have each checkpoint, and of all checkpoints together (4.8). */
export interface CheckpointRatios {
  perCheckpoint: Record<CheckpointKey, number>;
  overall: number;
}

export function computeCheckpointRatios(
  topics: readonly Pick<Topic, 'checkpoints'>[],
): CheckpointRatios {
  const ratio = (key: CheckpointKey) =>
    topics.length === 0
      ? 0
      : topics.filter((topic) => topic.checkpoints[key]).length / topics.length;
  const perCheckpoint: Record<CheckpointKey, number> = {
    earlyBird: ratio('earlyBird'),
    intermediate: ratio('intermediate'),
    revisionDone: ratio('revisionDone'),
    pro: ratio('pro'),
  };
  const overall =
    CHECKPOINT_KEYS.reduce((sum, key) => sum + perCheckpoint[key], 0) /
    CHECKPOINT_KEYS.length;
  return { perCheckpoint, overall };
}

export interface SubjectProgress extends CheckpointRatios {
  subject: Subject;
  topics: Topic[];
}

/** Checkpoint completion of every subject that has topics, both sorted by name (7.2). */
export function subjectProgress(
  subjects: readonly Subject[],
  topics: readonly Topic[],
): SubjectProgress[] {
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name);
  return [...subjects]
    .sort(byName)
    .map((subject) => {
      const own = topics.filter((topic) => topic.subjectId === subject.id).sort(byName);
      return { subject, topics: own, ...computeCheckpointRatios(own) };
    })
    .filter((progress) => progress.topics.length > 0);
}
