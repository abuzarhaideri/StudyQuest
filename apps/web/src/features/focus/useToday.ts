'use client';

import { useEffect, useMemo, useState } from 'react';
import { computeProgress, currentStreakAt } from '@studyquest/shared';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { dailyTotals } from '@/lib/calculations/dailyTotals';
import { buildDayLine, type DayLine } from '@/lib/calculations/dayLine';
import {
  getDb,
  listSubjects,
  runtimeTimezone,
  sessionsByRange,
  todayLocal,
} from '@/lib/db';
import type { Subject } from '@/lib/db/schema';

async function loadToday() {
  const db = getDb();
  const [sessions, subjects] = await Promise.all([
    sessionsByRange(db, {}),
    listSubjects(db),
  ]);
  const today = todayLocal();
  const totals = dailyTotals(sessions);
  return {
    sessions,
    subjects,
    today,
    minutes: totals.find(({ day }) => day === today)?.minutes ?? 0,
    streak: currentStreakAt(computeProgress(totals).latestRun, Date.now()),
  };
}

export interface Today {
  minutes: number;
  streak: number;
  subjects: Subject[];
  line: DayLine;
  tz: string;
  nowMs: number;
}

/** Today's study time and sessions for the page around the timer; null until loaded. */
export function useToday(): Today | null {
  const { data } = useLocalQuery(loadToday, 'Today could not be loaded.');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Moves the marker on the line.
  useEffect(() => {
    const interval = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, []);

  return useMemo(() => {
    if (!data) return null;
    const { sessions, subjects, today, minutes, streak } = data;
    const tz = runtimeTimezone();
    const line = buildDayLine(sessions, subjects, today, tz, nowMs);
    return { minutes, streak, subjects, line, tz, nowMs };
  }, [data, nowMs]);
}
