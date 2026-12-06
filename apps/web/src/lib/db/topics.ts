/**
 * Topic repository (Requirements 4.4–4.6, 4.9, 4.10).
 *
 * Topics belong to subjects and are unique by name within their
 * subject. Deleting a topic preserves its sessions with a name
 * snapshot and null references (4.9), transactionally.
 */

import type { StudyQuestDatabase } from './db';
import { DuplicateNameError, RepositoryError } from './errors';
import {
  CHECKPOINT_KEYS,
  EMPTY_CHECKPOINTS,
  type CheckpointKey,
  type Checkpoints,
  type Topic,
} from './schema';

export interface TopicInput {
  subjectId: string;
  name: string;
  note?: string | null;
}

export interface TopicPatch {
  name?: string;
  note?: string | null;
  checkpoints?: Checkpoints;
}

export async function addTopic(
  db: StudyQuestDatabase,
  input: TopicInput,
): Promise<Topic> {
  const name = input.name.trim();
  if (name.length === 0) {
    throw new RepositoryError('Topic name must not be empty.', 'VALIDATION');
  }
  return db.transaction('rw', db.topics, db.subjects, async () => {
    const subject = await db.subjects.get(input.subjectId);
    if (!subject) {
      throw new RepositoryError(
        `Subject ${input.subjectId} does not exist.`,
        'NOT_FOUND',
      );
    }
    const dup = await db.topics
      .where('[subjectId+name]')
      .equals([input.subjectId, name])
      .first();
    if (dup) throw new DuplicateNameError('topic', name, subject.name);

    const topic: Topic = {
      id: crypto.randomUUID(),
      subjectId: input.subjectId,
      name,
      note: input.note?.trim() ? input.note.trim() : null,
      checkpoints: { ...EMPTY_CHECKPOINTS },
      createdAt: new Date().toISOString(),
    };
    await db.topics.add(topic);
    return topic;
  });
}

export function listTopicsBySubject(
  db: StudyQuestDatabase,
  subjectId: string,
): Promise<Topic[]> {
  return db.topics.where('subjectId').equals(subjectId).toArray();
}

export function getTopic(
  db: StudyQuestDatabase,
  id: string,
): Promise<Topic | undefined> {
  return db.topics.get(id);
}

export async function updateTopic(
  db: StudyQuestDatabase,
  id: string,
  patch: TopicPatch,
): Promise<Topic> {
  return db.transaction('rw', db.topics, db.subjects, async () => {
    const existing = await db.topics.get(id);
    if (!existing) {
      throw new RepositoryError(`Topic ${id} does not exist.`, 'NOT_FOUND');
    }
    let name = existing.name;
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (trimmed.length === 0) {
        throw new RepositoryError('Topic name must not be empty.', 'VALIDATION');
      }
      if (trimmed !== existing.name) {
        const dup = await db.topics
          .where('[subjectId+name]')
          .equals([existing.subjectId, trimmed])
          .first();
        if (dup && dup.id !== id) {
          const subject = await db.subjects.get(existing.subjectId);
          throw new DuplicateNameError('topic', trimmed, subject?.name);
        }
      }
      name = trimmed;
    }
    const updated: Topic = {
      ...existing,
      name,
      note:
        patch.note === undefined
          ? existing.note
          : patch.note?.trim()
            ? patch.note.trim()
            : null,
      checkpoints: patch.checkpoints ?? existing.checkpoints,
    };
    await db.topics.put(updated);
    return updated;
  });
}

/**
 * Toggles ONE checkpoint independently of the other three (4.5) and
 * persists immediately (4.6).
 */
export async function toggleCheckpoint(
  db: StudyQuestDatabase,
  topicId: string,
  key: CheckpointKey,
): Promise<Topic> {
  if (!CHECKPOINT_KEYS.includes(key)) {
    throw new RepositoryError(`Unknown checkpoint: ${key}`, 'VALIDATION');
  }
  return db.transaction('rw', db.topics, async () => {
    const existing = await db.topics.get(topicId);
    if (!existing) {
      throw new RepositoryError(`Topic ${topicId} does not exist.`, 'NOT_FOUND');
    }
    const updated: Topic = {
      ...existing,
      checkpoints: {
        ...existing.checkpoints,
        [key]: !existing.checkpoints[key],
      },
    };
    await db.topics.put(updated);
    return updated;
  });
}

/**
 * Deletes one topic (4.9): sessions keep a topic-name snapshot and a
 * null reference, the subject and sibling topics stay intact, all in
 * one transaction.
 */
export async function deleteTopicWithSnapshots(
  db: StudyQuestDatabase,
  id: string,
): Promise<number> {
  return db.transaction(
    'rw',
    db.topics,
    db.sessions,
    db.timerState,
    async () => {
      const topic = await db.topics.get(id);
      if (!topic) {
        throw new RepositoryError(`Topic ${id} does not exist.`, 'NOT_FOUND');
      }

      const affected = await db.sessions.where('topicId').equals(id).toArray();
      for (const session of affected) {
        await db.sessions.put({
          ...session,
          topicId: null,
          topicNameSnapshot: topic.name,
        });
      }

      const timer = await db.timerState.get('active');
      if (timer?.topicId === id) {
        await db.timerState.put({
          ...timer,
          topicId: null,
          updatedAt: new Date().toISOString(),
        });
      }

      await db.topics.delete(id);
      return affected.length;
    },
  );
}

/** Per-subject checkpoint completion ratios (4.8). */
export async function checkpointRatios(
  db: StudyQuestDatabase,
  subjectId: string,
): Promise<{ perCheckpoint: Record<CheckpointKey, number>; overall: number }> {
  const topics = await listTopicsBySubject(db, subjectId);
  if (topics.length === 0) {
    const empty = Object.fromEntries(
      CHECKPOINT_KEYS.map((k) => [k, 0]),
    ) as Record<CheckpointKey, number>;
    return { perCheckpoint: empty, overall: 0 };
  }
  let completedFlagCount = 0;
  const perCheckpoint = {} as Record<CheckpointKey, number>;
  for (const key of CHECKPOINT_KEYS) {
    const done = topics.filter((t) => t.checkpoints[key]).length;
    perCheckpoint[key] = done / topics.length;
    completedFlagCount += done;
  }
  const totalFlags = topics.length * CHECKPOINT_KEYS.length;
  return { perCheckpoint, overall: completedFlagCount / totalFlags };
}
