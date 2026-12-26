'use client';

import { useLocalQuery, type LocalQuery } from '@/hooks/useLocalQuery';
import { computeDashboard, type DashboardStats } from '@/lib/calculations/dashboard';
import { getDb, sessionsByRange, todayLocal, upcomingExams, type Exam } from '@/lib/db';

export interface DashboardData extends DashboardStats {
  nextExam: Exam | null;
}

/** Statistics always come from the full session history, never from a cache (2.6). */
async function loadDashboard(): Promise<DashboardData> {
  const db = getDb();
  const [sessions, exams] = await Promise.all([
    sessionsByRange(db, {}),
    upcomingExams(db),
  ]);
  return {
    ...computeDashboard(sessions, todayLocal(), Date.now()),
    nextExam: exams[0] ?? null,
  };
}

export function useDashboard(): LocalQuery<DashboardData> {
  return useLocalQuery(loadDashboard, 'The dashboard could not be loaded.');
}
