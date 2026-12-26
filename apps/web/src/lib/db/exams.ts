/**
 * Exam repository (Requirements 6.1–6.3, 6.6). Private to IndexedDB.
 * Exam dates are validated as real future local calendar dates.
 */

import type { StudyQuestDatabase } from './db';
import { isValidDayKey, todayLocal } from './dayKey';
import { RepositoryError } from './errors';
import type { Exam } from './schema';

export interface ExamInput {
  title: string;
  subjectId?: string | null;
  examDateLocal: string; // 'YYYY-MM-DD'
  note?: string | null;
}

export interface ExamPatch {
  title?: string;
  subjectId?: string | null;
  subjectNameSnapshot?: string | null;
  examDateLocal?: string;
  note?: string | null;
}

function assertRealCalendarDate(day: string): void {
  if (!isValidDayKey(day)) {
    throw new RepositoryError('Exam date must be a real calendar date.', 'VALIDATION');
  }
}

export async function addExam(db: StudyQuestDatabase, input: ExamInput): Promise<Exam> {
  const title = input.title.trim();
  if (title.length === 0) {
    throw new RepositoryError('Exam title must not be empty.', 'VALIDATION');
  }
  assertRealCalendarDate(input.examDateLocal);
  if (input.examDateLocal <= todayLocal()) {
    throw new RepositoryError('Exam date must be in the future.', 'VALIDATION');
  }
  return db.transaction('rw', db.exams, db.subjects, async () => {
    if (input.subjectId != null) {
      const subject = await db.subjects.get(input.subjectId);
      if (!subject) {
        throw new RepositoryError('The selected subject no longer exists.', 'NOT_FOUND');
      }
    }
    const exam: Exam = {
      id: crypto.randomUUID(),
      title,
      subjectId: input.subjectId ?? null,
      subjectNameSnapshot: null,
      examDateLocal: input.examDateLocal,
      note: input.note?.trim() ? input.note.trim() : null,
      createdAt: new Date().toISOString(),
    };
    await db.exams.add(exam);
    return exam;
  });
}

export async function updateExam(
  db: StudyQuestDatabase,
  id: string,
  patch: ExamPatch,
): Promise<Exam> {
  return db.transaction('rw', db.exams, db.subjects, async () => {
    const existing = await db.exams.get(id);
    if (!existing) {
      throw new RepositoryError('This exam no longer exists.', 'NOT_FOUND');
    }
    let examDateLocal = existing.examDateLocal;
    if (patch.examDateLocal !== undefined) {
      assertRealCalendarDate(patch.examDateLocal);
      examDateLocal = patch.examDateLocal;
    }
    // An exam that has already passed keeps its date when other fields change.
    if (examDateLocal <= todayLocal() && examDateLocal !== existing.examDateLocal) {
      throw new RepositoryError('Exam date must be in the future.', 'VALIDATION');
    }
    const subjectId =
      patch.subjectId === undefined ? existing.subjectId : patch.subjectId;
    // The snapshot is the name of a DELETED subject: a live link replaces it,
    // null on an already detached exam keeps it unless it is patched too.
    const subjectNameSnapshot =
      subjectId !== null
        ? null
        : patch.subjectNameSnapshot === undefined
          ? existing.subjectNameSnapshot
          : patch.subjectNameSnapshot;
    if (subjectId != null) {
      const subject = await db.subjects.get(subjectId);
      if (!subject) {
        throw new RepositoryError('The selected subject no longer exists.', 'NOT_FOUND');
      }
    }
    const updated: Exam = {
      ...existing,
      title: patch.title === undefined ? existing.title : patch.title.trim(),
      examDateLocal,
      subjectId,
      subjectNameSnapshot,
      note:
        patch.note === undefined
          ? existing.note
          : patch.note?.trim()
            ? patch.note.trim()
            : null,
    };
    if (updated.title.length === 0) {
      throw new RepositoryError('Exam title must not be empty.', 'VALIDATION');
    }
    await db.exams.put(updated);
    return updated;
  });
}

export async function removeExam(db: StudyQuestDatabase, id: string): Promise<void> {
  await db.transaction('rw', db.exams, async () => {
    if (!(await db.exams.get(id))) {
      throw new RepositoryError('This exam no longer exists.', 'NOT_FOUND');
    }
    await db.exams.delete(id);
  });
}

/** Exams after `today` ascending by date (dashboard countdown, 6.5). */
export function upcomingExams(
  db: StudyQuestDatabase,
  today: string = todayLocal(),
): Promise<Exam[]> {
  return db.exams.where('examDateLocal').above(today).sortBy('examDateLocal');
}

/** Exams whose date has arrived, latest first — kept, not deleted (6.4). */
export function pastExams(
  db: StudyQuestDatabase,
  today: string = todayLocal(),
): Promise<Exam[]> {
  return db.exams
    .where('examDateLocal')
    .belowOrEqual(today)
    .reverse()
    .sortBy('examDateLocal');
}

export function listExams(db: StudyQuestDatabase): Promise<Exam[]> {
  return db.exams.orderBy('examDateLocal').toArray();
}
