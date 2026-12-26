/** Topics as a checklist and as a path through a subject (pure). */
import { CHECKPOINT_KEYS, type Subject } from '../db/schema';
import type { TopicRow } from './topicSheet';

export type TopicFilter = 'all' | 'revise' | 'new' | 'finished';

export type TopicState = 'new' | 'started' | 'finished';

export function topicState({ checkpointsDone, lastDay }: TopicRow): TopicState {
  if (checkpointsDone === CHECKPOINT_KEYS.length) return 'finished';
  return checkpointsDone > 0 || lastDay !== null ? 'started' : 'new';
}

/** "To revise" is what was begun and does not have the revision ticked yet. */
export function matchesFilter(row: TopicRow, filter: TopicFilter): boolean {
  if (filter === 'all') return true;
  const state = topicState(row);
  if (filter === 'revise') {
    return state === 'started' && !row.topic.checkpoints.revisionDone;
  }
  return state === filter;
}

/** The order the topics were added in, which is how a syllabus is typed in. */
export function inPathOrder(rows: readonly TopicRow[]): TopicRow[] {
  return [...rows].sort(
    (a, b) =>
      a.topic.createdAt.localeCompare(b.topic.createdAt) ||
      a.topic.id.localeCompare(b.topic.id),
  );
}

export interface SubjectTopics {
  subject: Subject;
  rows: TopicRow[];
  finished: number;
}

/** One group per subject, also for subjects without topics. */
export function groupBySubject(
  rows: readonly TopicRow[],
  subjects: readonly Subject[],
): SubjectTopics[] {
  const ordered = inPathOrder(rows);
  return subjects.map((subject) => {
    const own = ordered.filter((row) => row.subject.id === subject.id);
    return {
      subject,
      rows: own,
      finished: own.filter((row) => topicState(row) === 'finished').length,
    };
  });
}

/** Which part of a long path to show: `size` topics with the next one near the start. */
export function pathWindow(count: number, nextIndex: number, size: number): number {
  return Math.max(0, Math.min(nextIndex - 2, count - size));
}
