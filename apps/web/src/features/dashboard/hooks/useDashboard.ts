'use client';

import { useLocalQuery, type LocalQuery } from '@/hooks/useLocalQuery';
import { computeDashboard, type DashboardStats } from '@/lib/calculations/dashboard';
import { buildStudyBlocks, type StudyBlocks } from '@/lib/calculations/studyBlocks';
import { suggestTopic } from '@/lib/calculations/studyNext';
import { buildTopicSheet, type TopicRow } from '@/lib/calculations/topicSheet';
import {
  getDb,
  listSubjects,
  sessionsByRange,
  todayLocal,
  upcomingExams,
  type Exam,
  type Subject,
} from '@/lib/db';
import { listTopics } from '@/lib/db/topics';

export interface DashboardData extends DashboardStats {
  subjects: Subject[];
  rows: TopicRow[];
  blocks: StudyBlocks;
  /** The topic to continue with, if any is unfinished. */
  next: TopicRow | null;
  nextExam: Exam | null;
}

/** Statistics always come from the full session history, never from a cache (2.6). */
async function loadDashboard(): Promise<DashboardData> {
  const db = getDb();
  const [sessions, subjects, topics, exams] = await Promise.all([
    sessionsByRange(db, {}),
    listSubjects(db),
    listTopics(db),
    upcomingExams(db),
  ]);
  const today = todayLocal();
  const nextExam = exams[0] ?? null;
  const { rows } = buildTopicSheet(sessions, subjects, topics);
  return {
    ...computeDashboard(sessions, today, Date.now()),
    subjects,
    rows,
    blocks: buildStudyBlocks(sessions, subjects, today),
    next: suggestTopic(rows, nextExam?.subjectId ?? null),
    nextExam,
  };
}

export function useDashboard(): LocalQuery<DashboardData> {
  return useLocalQuery(loadDashboard, 'Your study data could not be loaded.');
}
