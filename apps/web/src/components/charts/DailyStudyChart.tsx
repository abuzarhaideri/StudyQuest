'use client';

/**
 * DailyStudyChart — Recharts BarChart of study minutes per day.
 *
 * Uses CSS variables for colours so the chart adapts to light/dark themes
 * (Requirement 7.6).
 */

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { QUALIFYING_MINUTES } from '@studyquest/shared';

export interface DailyDataPoint {
  dayKey: string;
  label: string; // short date label for X axis
  minutes: number;
}

interface Props {
  data: DailyDataPoint[];
  height?: number;
}

function formatMinutes(v: number): string {
  if (v < 60) return `${Math.round(v)}m`;
  const h = Math.floor(v / 60);
  const m = Math.round(v % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function DailyStudyChart({ data, height = 200 }: Props) {
  if (data.length === 0) return null;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--color-border)"
          vertical={false}
        />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          interval="preserveStartEnd"
        />
        <YAxis
          tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: number) => `${v}m`}
        />
        <Tooltip
          formatter={(value) => [formatMinutes(Number(value)), 'Study time'] as [string, string]}
          contentStyle={{
            background: 'var(--color-card)',
            border: '1px solid var(--color-border)',
            borderRadius: '8px',
            color: 'var(--color-foreground)',
            fontSize: '12px',
          }}
        />
        <Bar dataKey="minutes" radius={[4, 4, 0, 0]} maxBarSize={40}>
          {data.map((entry) => (
            <Cell
              key={entry.dayKey}
              fill={
                entry.minutes >= QUALIFYING_MINUTES
                  ? 'var(--color-primary)'
                  : 'var(--color-accent)'
              }
              opacity={0.85}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
