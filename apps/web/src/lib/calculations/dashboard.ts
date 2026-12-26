import {
  QUALIFYING_MINUTES,
  addDays,
  computeProgress,
  currentStreakAt,
} from '@studyquest/shared';
import { daySeries, type DayMinutes } from './analytics';
import { monthCalendar, type MonthCalendar } from './calendar';
import { dailyTotals, type SessionLike } from './dailyTotals';

export interface DashboardStats {
  /** False only when no session was ever recorded. */
  hasSessions: boolean;
  today: string;
  todayMinutes: number;
  /** Progress towards a qualifying day: whole percent, 100 only once it qualifies. */
  progressPct: number;
  /** The last seven local days, oldest first. */
  last7Days: DayMinutes[];
  currentStreak: number;
  totalXp: number;
  month: MonthCalendar;
}

/** Everything the dashboard shows about study time, from the full history (2.1, 2.2, 2.6). */
export function computeDashboard(
  sessions: readonly SessionLike[],
  today: string,
  nowMs: number,
): DashboardStats {
  const totals = dailyTotals(sessions);
  const { latestRun, totalXp } = computeProgress(totals);
  const last7Days = daySeries(totals, addDays(today, -6), today);
  const todayMinutes = last7Days[last7Days.length - 1]?.minutes ?? 0;

  return {
    hasSessions: sessions.length > 0,
    today,
    todayMinutes,
    progressPct: Math.min(100, Math.floor((todayMinutes / QUALIFYING_MINUTES) * 100)),
    last7Days,
    currentStreak: currentStreakAt(latestRun, nowMs),
    totalXp,
    month: monthCalendar(totals, today),
  };
}
