'use client';

import { useMemo, useState } from 'react';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { computeAnalytics, type DateRangeOption } from '@/lib/calculations/analytics';
import { yearGrid } from '@/lib/calculations/calendar';
import { dailyTotals } from '@/lib/calculations/dailyTotals';
import { subjectProgress } from '@/lib/calculations/subjectProgress';
import { todayLocal } from '@/lib/db';
import { loadStudyData } from '../loadStudyData';

async function loadAnalyticsSource() {
  return { ...(await loadStudyData()), today: todayLocal() };
}

export function useAnalytics() {
  const [dateRange, setDateRange] = useState<DateRangeOption>('30d');
  const { data, loading, error, retry } = useLocalQuery(
    loadAnalyticsSource,
    'Your analytics could not be loaded.',
  );

  const analytics = useMemo(
    () => data && computeAnalytics(data.sessions, data.subjects, dateRange, data.today),
    [data, dateRange],
  );
  const year = useMemo(
    () =>
      data && data.sessions.length > 0
        ? yearGrid(dailyTotals(data.sessions), data.today)
        : undefined,
    [data],
  );
  const progress = useMemo(
    () => (data ? subjectProgress(data.subjects, data.topics) : []),
    [data],
  );

  return {
    dateRange,
    setDateRange,
    analytics,
    year,
    subjects: data?.subjects ?? [],
    progress,
    loading,
    error,
    retry,
  };
}
