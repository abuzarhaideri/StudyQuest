'use client';

import { QUALIFYING_MINUTES } from '@studyquest/shared';
import type { DayMinutes } from '@/lib/calculations/analytics';
import { formatDay } from '@/lib/calculations/format';
import { MinutesChart } from './MinutesChart';

interface DailyStudyChartProps {
  label: string;
  days: DayMinutes[];
  height?: number;
}

/** Study time per local day against the qualifying goal. */
export function DailyStudyChart({ label, days, height }: DailyStudyChartProps) {
  const tickFormat: Intl.DateTimeFormatOptions =
    days.length <= 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' };
  return (
    <MinutesChart
      label={label}
      unit="Day"
      goalMinutes={QUALIFYING_MINUTES}
      height={height}
      points={days.map(({ day, minutes }) => ({
        key: day,
        tick: formatDay(day, tickFormat),
        title: formatDay(day, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        minutes,
      }))}
    />
  );
}
