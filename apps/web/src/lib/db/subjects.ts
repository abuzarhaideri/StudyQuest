/**
 * Subject repository (Requirements 4.1–4.3, 4.9, 4.10).
 *
 * Deleting a subject NEVER deletes sessions: within one transaction
 * the repository (a) snapshots the subject name (and each deleted
 * topic's name) onto every affected session, (b) nulls the references,
 * (c) deletes the topics and the subject. Exam and timer references
 * are nulled with snapshots too so no broken refs remain.
 */

import type { StudyQuestDatabase } from './db';
import { DuplicateNameError, RepositoryError } from './errors';
import type { Subject } from './schema';

export interface SubjectInput {
  name: string;
  color?: string | null;
}

export interface SubjectPatch {
  name?: string;
  color?: string | null;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function addSubject(
  db: StudyQuestDatabase,
  input: SubjectInput,
): Promise<Subject> {
  const name = input.name.trim();
  if (name.length === 0) {
    throw new RepositoryError('Subject name must not be empty.', 'VALIDATION');
  }
  if (input.color != null && !HEX_COLOR.test(input.color)) {
    throw new RepositoryError(
      'Subject color must be a 6-digit hex value like #1a2b3c.',
      'VALIDATION',
    );
  }
  return db.transaction('rw', db.subjects, async () => {
    const existing = await db.subjects.where('name').equals(name).first();
    if (existing) {
      throw new DuplicateNameError('subject', name);
    }
    const subject: Subject = {
      id: crypto.randomUUID(),
      name,
      color: input.color ?? null,
      createdAt: new Date().toISOString(),
    };
    await db.subjects.add(subject);
    return subject;
  });
}

export function listSubjects(db: StudyQuestDatabase): Promise<Subject[]> {
  return db.subjects.orderBy('createdAt').toArray();
}

export function getSubject(
  db: StudyQuestDatabase,
  id: string,
): Promise<Subject | undefined> {
  return db.subjects.get(id);
}

export async function updateSubject(
  db: StudyQuestDatabase,
  id: string,
  patch: SubjectPatch,
): Promise<Subject> {
  return db.transaction('rw', db.subjects, async () => {
    const existing = await db.subjects.get(id);
    if (!existing) {
      throw new RepositoryError(`Subject ${id} does not exist.`, 'NOT_FOUND');
    }
    let name = existing.name;
    if (patch.name !== undefined) {
      const trimmed = patch.name.trim();
      if (trimmed.length === 0) {
        throw new RepositoryError('Subject name must not be empty.', 'VALIDATION');
      }
      if (trimmed !== existing.name) {
        const dup = await db.subjects.where('name').equals(trimmed).first();
        if (dup && dup.id !== id) throw new DuplicateNameError('subject', trimmed);
      }
      name = trimmed;
    }
    const color =
      patch.color === undefined
        ? existing.color
        : patch.color === null
          ? null
          : validatedColor(patch.color);
    const updated: Subject = { ...existing, name, color };
    await db.subjects.put(updated);
    return updated;
  });
}

function validatedColor(color: string): string {
  if (!HEX_COLOR.test(color)) {
    throw new RepositoryError(
      'Subject color must be a 6-digit hex value like #1a2b3c.',
      'VALIDATION',
    );
  }
  return color;
}

/**
 * Deletion policy (4.3, 4.9, 4.10), fully transactional:
 * sessions are preserved with frozen name snapshots and null refs;
 * the subject's topics, exams and timer links are detached; then the
 * subject and topics are deleted.
 */
export async function deleteSubjectWithSnapshots(
  db: StudyQuestDatabase,
  id: string,
): Promise<{ sessions: number; topics: number }> {
  return db.transaction(
    'rw',
    db.subjects,
    db.topics,
    db.sessions,
    db.exams,
    db.timerState,
    async () => {
      const subject = await db.subjects.get(id);
      if (!subject) {
        throw new RepositoryError(`Subject ${id} does not exist.`, 'NOT_FOUND');
      }

      // 1. Snapshot topic names onto their sessions, then null refs.
      const topics = await db.topics.where('subjectId').equals(id).toArray();
      for (const topic of topics) {
        const affected = await db.sessions
          .where('topicId')
          .equals(topic.id)
          .toArray();
        for (const session of affected) {
          await db.sessions.put({
            ...session,
            topicId: null,
            topicNameSnapshot: topic.name,
          });
        }
      }

      // 2. Snapshot the subject name onto its sessions, then null refs.
      const subjectSessions = await db.sessions
        .where('subjectId')
        .equals(id)
        .toArray();
      for (const session of subjectSessions) {
        await db.sessions.put({
          ...session,
          subjectId: null,
          subjectNameSnapshot: subject.name,
        });
      }

      // 3. Detach exam references (history keeps a name snapshot).
      const affectedExams = await db.exams
        .where('subjectId')
        .equals(id)
        .toArray();
      for (const exam of affectedExams) {
        await db.exams.put({
          ...exam,
          subjectId: null,
          subjectNameSnapshot: exam.subjectNameSnapshot ?? subject.name,
        });
      }

      // 4. Detach any live timer references.
      const timer = await db.timerState.get('active');
      if (timer) {
        let updated = { ...timer };
        if (updated.subjectId === id) {
          updated = { ...updated, subjectId: null };
        }
        if (updated.topicId != null && topics.some((t) => t.id === updated.topicId)) {
          updated = { ...updated, topicId: null };
        }
        if (updated !== timer) {
          await db.timerState.put({
            ...updated,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      // 5. Delete topics, then the subject.
      await db.topics.where('subjectId').equals(id).delete();
      await db.subjects.delete(id);

      return {
        sessions: subjectSessions.length,
        topics: topics.length,
      };
    },
  );
}
