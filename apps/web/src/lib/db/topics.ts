/**
 * Topic repository (Requirements 4.4–4.6, 4.9, 4.10).
 *
 * Topics belong to subjects and are unique by name within their
 * subject. Deleting a topic preserves its sessions with a name
 * snapshot and null references (4.9), transactionally.
 */

import {
  computeCheckpointRatios,
  type CheckpointRatios,
} from '../calculations/subjectProgress';
import type { StudyQuestDatabase } from './db';
import { DuplicateNameError, RepositoryError } from './errors';
import { sameName } from './subjects';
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
      throw new RepositoryError('This subject no longer exists.', 'NOT_FOUND');
    }
    const duplicate = await db.topics
      .where('subjectId')
      .equals(input.subjectId)
      .filter((t) => sameName(t.name, name))
      .first();
    if (duplicate) throw new DuplicateNameError('topic', duplicate.name, subject.name);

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

/** Topics of one subject, oldest first. */
export function listTopicsBySubject(
  db: StudyQuestDatabase,
  subjectId: string,
): Promise<Topic[]> {
  return db.topics.where('subjectId').equals(subjectId).sortBy('createdAt');
}

/** Every topic, oldest first. */
export function listTopics(db: StudyQuestDatabase): Promise<Topic[]> {
  return db.topics.toCollection().sortBy('createdAt');
}

export function getTopic(db: StudyQuestDatabase, id: string): Promise<Topic | undefined> {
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
      throw new RepositoryError('This topic no longer exists.', 'NOT_FOUND');
    }
    let name = existing.name;
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (trimmed.length === 0) {
        throw new RepositoryError('Topic name must not be empty.', 'VALIDATION');
      }
      if (trimmed !== existing.name) {
        const duplicate = await db.topics
          .where('subjectId')
          .equals(existing.subjectId)
          .filter((t) => t.id !== id && sameName(t.name, trimmed))
          .first();
        if (duplicate) {
          const subject = await db.subjects.get(existing.subjectId);
          throw new DuplicateNameError('topic', duplicate.name, subject?.name);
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
 * Changes ONE checkpoint independently of the other three (4.5) and
 * persists immediately (4.6). Without `done` it becomes the opposite of what is stored.
 */
export async function toggleCheckpoint(
  db: StudyQuestDatabase,
  topicId: string,
  key: CheckpointKey,
  done?: boolean,
): Promise<Topic> {
  if (!CHECKPOINT_KEYS.includes(key)) {
    throw new RepositoryError(`Unknown checkpoint: ${key}`, 'VALIDATION');
  }
  return db.transaction('rw', db.topics, async () => {
    const existing = await db.topics.get(topicId);
    if (!existing) {
      throw new RepositoryError('This topic no longer exists.', 'NOT_FOUND');
    }
    const updated: Topic = {
      ...existing,
      checkpoints: {
        ...existing.checkpoints,
        [key]: done ?? !existing.checkpoints[key],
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
  return db.transaction('rw', db.topics, db.sessions, db.timerState, async () => {
    const topic = await db.topics.get(id);
    if (!topic) {
      throw new RepositoryError('This topic no longer exists.', 'NOT_FOUND');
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
        topicNameSnapshot: topic.name,
        updatedAt: new Date().toISOString(),
      });
    }

    await db.topics.delete(id);
    return affected.length;
  });
}

export async function checkpointRatios(
  db: StudyQuestDatabase,
  subjectId: string,
): Promise<CheckpointRatios> {
  return computeCheckpointRatios(await listTopicsBySubject(db, subjectId));
}
