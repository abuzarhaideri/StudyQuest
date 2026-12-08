'use client';

/**
 * useAnalytics — computes analytics data from local IndexedDB for the
 * selected date range (Requirements 7.1, 7.2, 7.5, 7.7).
 *
 * All computation is local; no network access required (Requirement 7.7).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { sessionsByRange } from '@/lib/db/sessions';
import { listSubjects } from '@/lib/db/subjects';
import { dailyTotals } from '@/lib/calculations/dailyTotals';
import { computeSyncEntries } from '@/lib/calculations/syncSummary';
import { todayLocal } from '@/lib/db/dayKey';
import type { Subject } from '@/lib/db/schema';

// ── Date range ────────────────────────────────────────────────────────────

export type DateRangeOption = '7d' | '30d' | '90d' | 'all';

export const DATE_RANGE_LABELS: Record<DateRangeOption, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  all: 'All time',
};

function rangeStartDay(option: DateRangeOption, today: string): string | undefined {
  if (option === 'all') return undefined;
  const days = option === '7d' ? 7 : option === '30d' ? 30 : 90;
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d - days + 1));
  return [
    String(dt.getUTCFullYear()).padStart(4, '0'),
    String(dt.getUTCMonth() + 1).padStart(2, '0'),
    String(dt.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

// ── ISO week key ───────────────────────────────────────────────────────────

function isoWeekKey(dayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  // Find Monday of the week (ISO week starts on Monday).
  const dow = dt.getUTCDay(); // 0=Sun
  const diff = (dow === 0 ? -6 : 1 - dow);
  const mon = new Date(dt.getTime() + diff * 86_400_000);
  return [
    String(mon.getUTCFullYear()).padStart(4, '0'),
    String(mon.getUTCMonth() + 1).padStart(2, '0'),
    String(mon.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

// ── Types ─────────────────────────────────────────────────────────────────

export interface SubjectMinutes {
  subjectId: string;
  name: string;
  minutes: number;
}

export interface CheckpointCompletion {
  subjectId: string;
  name: string;
  overall: number; // 0–1
}

export interface AnalyticsData {
  dailyMinutes: Map<string, number>; // day key → minutes
  weeklyMinutes: Map<string, number>; // ISO week start (Mon) → minutes
  perSubjectMinutes: SubjectMinutes[];
  sanityFlags: Set<string>; // days with raw total > 1440
}

export interface UseAnalyticsState {
  dateRange: DateRangeOption;
  setDateRange: (r: DateRangeOption) => void;
  data: AnalyticsData | null;
  subjects: Subject[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useAnalytics(): UseAnalyticsState {
  const [dateRange, setDateRange] = useState<DateRangeOption>('30d');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const db = getDb();
      const today = todayLocal();
      const fromDay = rangeStartDay(dateRange, today);

      const [sessions, subjectList] = await Promise.all([
        sessionsByRange(db, { fromDay, toDay: today }),
        listSubjects(db),
      ]);

      setSubjects(subjectList);

      if (sessions.length === 0) {
        setData({
          dailyMinutes: new Map(),
          weeklyMinutes: new Map(),
          perSubjectMinutes: [],
          sanityFlags: new Set(),
        });
        return;
      }

      // Daily totals (de-overlapped).
      const totalsMap = dailyTotals(sessions);

      // Filter to range (dailyTotals includes all sessions; re-filter by range).
      const filteredTotals = new Map<string, number>();
      for (const [day, min] of totalsMap) {
        if (fromDay && day < fromDay) continue;
        if (day > today) continue;
        filteredTotals.set(day, min);
      }

      // Weekly aggregates.
      const weeklyMap = new Map<string, number>();
      for (const [day, min] of filteredTotals) {
        const week = isoWeekKey(day);
        weeklyMap.set(week, (weeklyMap.get(week) ?? 0) + min);
      }

      // Per-subject minutes (use snapshot name if subjectId is null).
      const subjectMap = new Map<string, { name: string; minutes: number }>();
      for (const session of sessions) {
        const mins =
          session.durationMin > 0 ? session.durationMin : 0;
        if (mins === 0) continue;
        const subjectKey = session.subjectId ?? '__none__';
        const name =
          session.subjectNameSnapshot ??
          (session.subjectId
            ? (subjectList.find((s) => s.id === session.subjectId)?.name ??
              'Unknown subject')
            : 'No subject');
        const existing = subjectMap.get(subjectKey);
        if (existing) {
          existing.minutes += mins;
        } else {
          subjectMap.set(subjectKey, { name, minutes: mins });
        }
      }

      const perSubjectMinutes: SubjectMinutes[] = [...subjectMap.entries()].map(
        ([subjectId, { name, minutes }]) => ({
          subjectId,
          name,
          minutes: Math.round(minutes),
        }),
      );
      perSubjectMinutes.sort((a, b) => b.minutes - a.minutes);

      // Sanity flags (days > 1440 raw minutes).
      const { sanityFlags } = computeSyncEntries(sessions);

      setData({
        dailyMinutes: filteredTotals,
        weeklyMinutes: weeklyMap,
        perSubjectMinutes,
        sanityFlags,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load analytics.',
      );
    } finally {
      setLoading(false);
    }
  }, [dateRange]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Keep setDateRange stable across renders.
  const stableSetDateRange = useMemo(
    () => (r: DateRangeOption) => setDateRange(r),
    [],
  );

  return {
    dateRange,
    setDateRange: stableSetDateRange,
    data,
    subjects,
    loading,
    error,
    reload,
  };
}
