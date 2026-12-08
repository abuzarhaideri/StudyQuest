'use client';

/**
 * useDashboard — loads and computes all dashboard statistics from local
 * IndexedDB (Requirements 2.1–2.6).
 *
 * Recomputes from full session history every load so corrections are
 * reflected immediately (Requirement 2.6).
 */

import { useCallback, useEffect, useState } from 'react';
import { QUALIFYING_MINUTES } from '@studyquest/shared';
import { getDb } from '@/lib/db/db';
import { upcomingExams } from '@/lib/db/exams';
import { sessionsByRange } from '@/lib/db/sessions';
import { dailyTotals } from '@/lib/calculations/dailyTotals';
import { qualifyingDaysFromHistory } from '@/lib/calculations/qualifyingDays';
import { computeStreaks } from '@/lib/calculations/streaks';
import { totalXpForHistory } from '@/lib/calculations/xp';
import { todayLocal } from '@/lib/db/dayKey';
import type { Exam } from '@/lib/db/schema';

/** {dayKey, minutes} pair for the bar chart. */
export interface DayBar {
  dayKey: string;
  minutes: number;
}

export interface DashboardData {
  /** Today's de-overlapped study minutes. */
  todayMinutes: number;
  /** Progress toward qualifying threshold, clamped 0–100. */
  progressPct: number;
  /** Last 7 days bar data, oldest→newest. */
  last7Days: DayBar[];
  currentStreak: number;
  longestStreak: number;
  totalXp: number;
  /** Nearest future exam, or null. */
  nextExam: Exam | null;
}

export interface UseDashboardState {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

function buildLast7Days(
  totalsMap: Map<string, number>,
  today: string,
): DayBar[] {
  const days: DayBar[] = [];
  // Build 7 consecutive day keys ending on today.
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    const key = [
      String(dt.getUTCFullYear()).padStart(4, '0'),
      String(dt.getUTCMonth() + 1).padStart(2, '0'),
      String(dt.getUTCDate()).padStart(2, '0'),
    ].join('-');
    days.push({ dayKey: key, minutes: totalsMap.get(key) ?? 0 });
  }
  return days;
}

export function useDashboard(): UseDashboardState {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const today = todayLocal();

      // Load all sessions (no date filter — Requirement 2.6: full history).
      const [allSessions, upcoming] = await Promise.all([
        sessionsByRange(db, {}),
        upcomingExams(db),
      ]);

      // Compute de-overlapped daily totals for the full history.
      const totalsMap = dailyTotals(allSessions);

      const todayMinutes = totalsMap.get(today) ?? 0;
      const progressPct = Math.min(
        100,
        Math.max(0, (todayMinutes / QUALIFYING_MINUTES) * 100),
      );

      const last7Days = buildLast7Days(totalsMap, today);

      const qDays = qualifyingDaysFromHistory(totalsMap);
      const streaks = computeStreaks(qDays, today);

      const totalXp = totalXpForHistory(totalsMap, streaks.milestoneBonus);

      const nextExam = upcoming.length > 0 ? (upcoming[0] ?? null) : null;

      setData({
        todayMinutes,
        progressPct,
        last7Days,
        currentStreak: streaks.current,
        longestStreak: streaks.longest,
        totalXp,
        nextExam,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load dashboard data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}
