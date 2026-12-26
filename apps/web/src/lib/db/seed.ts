/**
 * Seed helper for tests and local development (task 2.2).
 * All seeded records are ordinary private records.
 */

import type { StudyQuestDatabase } from './db';
import { addSession } from './sessions';
import { addSubject } from './subjects';
import { addTopic } from './topics';
import type { Subject, StudySession, Topic } from './schema';

export interface SeedOptions {
  subjects?: Array<{
    name: string;
    color?: string | null;
    topics?: Array<{ name: string; note?: string | null }>;
  }>;
  sessions?: Array<{
    startedAtUtc: string;
    durationMin: number;
    subjectIndex?: number;
    topicIndex?: number;
    tz?: string;
    source?: 'timer' | 'manual';
  }>;
}

export interface SeedResult {
  subjects: Subject[];
  topics: Topic[];
  sessions: StudySession[];
}

/** Populates a fresh database with sample private data. */
export async function seedDatabase(
  db: StudyQuestDatabase,
  options: SeedOptions = {},
): Promise<SeedResult> {
  const subjects: Subject[] = [];
  const topics: Topic[] = [];
  const sessions: StudySession[] = [];

  for (const spec of options.subjects ?? [
    {
      name: 'Mathematics',
      color: '#3b82f6',
      topics: [{ name: 'Calculus' }, { name: 'Linear Algebra' }],
    },
    { name: 'Physics', color: '#f59e0b', topics: [{ name: 'Mechanics' }] },
  ]) {
    const subject = await addSubject(db, {
      name: spec.name,
      color: spec.color ?? null,
    });
    subjects.push(subject);
    for (const topicSpec of spec.topics ?? []) {
      topics.push(
        await addTopic(db, {
          subjectId: subject.id,
          name: topicSpec.name,
          note: topicSpec.note ?? null,
        }),
      );
    }
  }

  for (const spec of options.sessions ?? []) {
    const subject =
      spec.subjectIndex !== undefined ? subjects[spec.subjectIndex] : undefined;
    const topic = spec.topicIndex !== undefined ? topics[spec.topicIndex] : undefined;
    sessions.push(
      await addSession(db, {
        startedAtUtc: spec.startedAtUtc,
        durationMin: spec.durationMin,
        subjectId: subject?.id ?? null,
        topicId: topic?.id ?? null,
        tz: spec.tz,
        source: spec.source ?? 'manual',
      }),
    );
  }

  return { subjects, topics, sessions };
}
