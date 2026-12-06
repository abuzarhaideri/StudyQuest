/**
 * Exam repository (Requirements 6.1–6.3, 6.6). Private to IndexedDB.
 * Exam dates are validated as real future local calendar dates.
 */

import { isValid, parse } from 'date-fns';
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
  examDateLocal?: string;
  note?: string | null;
}

function assertRealCalendarDate(day: string): void {
  const parsed = parse(day, 'yyyy-MM-dd', new Date(0));
  if (!isValidDayKey(day) || !isValid(parsed) || formatKey(parsed) !== day) {
    throw new RepositoryError(
      `examDateLocal must be a real calendar date in YYYY-MM-DD format (got "${day}").`,
      'VALIDATION',
    );
  }
}

function formatKey(d: Date): string {
  const y = d.getFullYear().toString().padStart(4, '0');
  const m = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function addExam(
  db: StudyQuestDatabase,
  input: ExamInput,
): Promise<Exam> {
  const title = input.title.trim();
  if (title.length === 0) {
    throw new RepositoryError('Exam title must not be empty.', 'VALIDATION');
  }
  assertRealCalendarDate(input.examDateLocal);
  if (input.examDateLocal <= todayLocal()) {
    throw new RepositoryError(
      'Exam date must be in the future.',
      'VALIDATION',
    );
  }
  return db.transaction('rw', db.exams, db.subjects, async () => {
    if (input.subjectId != null) {
      const subject = await db.subjects.get(input.subjectId);
      if (!subject) {
        throw new RepositoryError(
          `Subject ${input.subjectId} does not exist.`,
          'NOT_FOUND',
        );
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
      throw new RepositoryError(`Exam ${id} does not exist.`, 'NOT_FOUND');
    }
    let examDateLocal = existing.examDateLocal;
    if (patch.examDateLocal !== undefined) {
      assertRealCalendarDate(patch.examDateLocal);
      examDateLocal = patch.examDateLocal;
    }
    if (examDateLocal <= todayLocal() && examDateLocal !== existing.examDateLocal) {
      throw new RepositoryError('Exam date must be in the future.', 'VALIDATION');
    }
    const subjectId =
      patch.subjectId === undefined ? existing.subjectId : patch.subjectId;
    let subjectNameSnapshot = existing.subjectNameSnapshot;
    if (subjectId === null && existing.subjectId !== null) {
      const subject = await db.subjects.get(existing.subjectId);
      subjectNameSnapshot = subject?.name ?? subjectNameSnapshot;
    }
    if (subjectId != null) {
      const subject = await db.subjects.get(subjectId);
      if (!subject) {
        throw new RepositoryError(
          `Subject ${subjectId} does not exist.`,
          'NOT_FOUND',
        );
      }
    }
    const updated: Exam = {
      ...existing,
      title:
        patch.title === undefined ? existing.title : patch.title.trim(),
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
  const existing = await db.exams.get(id);
  if (!existing) {
    throw new RepositoryError(`Exam ${id} does not exist.`, 'NOT_FOUND');
  }
  await db.exams.delete(id);
}

/** Future exams ascending by date (dashboard countdown, 6.5). */
export function upcomingExams(db: StudyQuestDatabase): Promise<Exam[]> {
  const today = todayLocal();
  return db.exams
    .where('examDateLocal')
    .above(today)
    .sortBy('examDateLocal');
}

/** Exams whose date has arrived — kept, not deleted (6.4). */
export function pastExams(db: StudyQuestDatabase): Promise<Exam[]> {
  return db.exams
    .where('examDateLocal')
    .belowOrEqual(todayLocal())
    .reverse()
    .sortBy('examDateLocal');
}

export function listExams(db: StudyQuestDatabase): Promise<Exam[]> {
  return db.exams.orderBy('examDateLocal').toArray();
}
