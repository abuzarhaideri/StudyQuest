/** The table of topics on the home and subject pages (pure). */
import {
  CHECKPOINT_KEYS,
  type StudySession,
  type Subject,
  type Topic,
} from '../db/schema';
import { lastDayOf, studyFragments } from './dailyTotals';

export interface TopicRow {
  topic: Topic;
  subject: Subject;
  checkpointsDone: number;
  /** Study time linked to the topic; time shared by overlapping sessions counts once. */
  minutes: number;
  /** Last local day the topic was studied on, also when another session has the time. */
  lastDay: string | null;
}

export interface TopicSheet {
  rows: TopicRow[];
  /** Study time per subject id, including sessions without a topic. */
  subjectMinutes: ReadonlyMap<string, number>;
}

export function buildTopicSheet(
  sessions: readonly StudySession[],
  subjects: readonly Subject[],
  topics: readonly Topic[],
): TopicSheet {
  const topicMs = new Map<string, number>();
  const subjectMs = new Map<string, number>();
  const lastDays = new Map<string, string>();
  const add = (totals: Map<string, number>, id: string, ms: number) =>
    totals.set(id, (totals.get(id) ?? 0) + ms);

  for (const { session, startMs, endMs } of studyFragments(sessions)) {
    if (session.subjectId) add(subjectMs, session.subjectId, endMs - startMs);
    if (session.topicId) add(topicMs, session.topicId, endMs - startMs);
  }
  for (const session of sessions) {
    if (!session.topicId) continue;
    const day = lastDayOf(session);
    if (day > (lastDays.get(session.topicId) ?? '')) lastDays.set(session.topicId, day);
  }

  const toMinutes = (ms = 0) => Math.round(ms / 60_000);
  const bySubjectId = new Map(subjects.map((subject) => [subject.id, subject]));
  const rows = topics.flatMap((topic): TopicRow[] => {
    const subject = bySubjectId.get(topic.subjectId);
    if (!subject) return [];
    return [
      {
        topic,
        subject,
        checkpointsDone: CHECKPOINT_KEYS.filter((key) => topic.checkpoints[key]).length,
        minutes: toMinutes(topicMs.get(topic.id)),
        lastDay: lastDays.get(topic.id) ?? null,
      },
    ];
  });
  return {
    rows,
    subjectMinutes: new Map([...subjectMs].map(([id, ms]) => [id, toMinutes(ms)])),
  };
}

export interface CheckpointTally {
  /** Topics with all four checkpoints. */
  finished: number;
  done: number;
  possible: number;
}

export function tallyCheckpoints(rows: readonly TopicRow[]): CheckpointTally {
  return {
    finished: rows.filter(
      ({ checkpointsDone }) => checkpointsDone === CHECKPOINT_KEYS.length,
    ).length,
    done: rows.reduce((sum, { checkpointsDone }) => sum + checkpointsDone, 0),
    possible: rows.length * CHECKPOINT_KEYS.length,
  };
}
