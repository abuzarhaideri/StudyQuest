import type { StudyData } from '@/lib/calculations/csvExport';
import {
  getDb,
  listExams,
  listSubjects,
  listTopicsBySubject,
  sessionsByRange,
} from '@/lib/db';

/** Everything the user has recorded, straight from the local database. */
export async function loadStudyData(): Promise<StudyData> {
  const db = getDb();
  const [sessions, subjects, exams] = await Promise.all([
    sessionsByRange(db, {}),
    listSubjects(db),
    listExams(db),
  ]);
  const topics = await Promise.all(subjects.map(({ id }) => listTopicsBySubject(db, id)));
  return { sessions, subjects, topics: topics.flat(), exams };
}
