'use client';

import type { WeekMinutes } from '@/lib/calculations/analytics';
import { formatDay } from '@/lib/calculations/format';
import { MinutesChart } from './MinutesChart';

interface WeeklyStudyChartProps {
  label: string;
  weeks: WeekMinutes[];
}

/** Study time per ISO week (Monday to Sunday). */
export function WeeklyStudyChart({ label, weeks }: WeeklyStudyChartProps) {
  return (
    <MinutesChart
      label={label}
      unit="Week starting"
      points={weeks.map(({ weekStart, minutes }) => ({
        key: weekStart,
        tick: formatDay(weekStart, { month: 'short', day: 'numeric' }),
        title: formatDay(weekStart, { month: 'short', day: 'numeric', year: 'numeric' }),
        minutes,
      }))}
    />
  );
}
