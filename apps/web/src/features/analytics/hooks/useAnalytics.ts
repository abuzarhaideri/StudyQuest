'use client';

import { useMemo, useState } from 'react';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { computeAnalytics, type DateRangeOption } from '@/lib/calculations/analytics';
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
  const progress = useMemo(
    () => (data ? subjectProgress(data.subjects, data.topics) : []),
    [data],
  );

  return { dateRange, setDateRange, analytics, progress, loading, error, retry };
}
