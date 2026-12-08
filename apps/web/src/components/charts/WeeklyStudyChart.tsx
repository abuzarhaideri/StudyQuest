'use client';

/**
 * WeeklyStudyChart — Recharts BarChart of study minutes per ISO week.
 *
 * Uses CSS variables for colours so the chart adapts to light/dark themes
 * (Requirement 7.6).
 */

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface WeeklyDataPoint {
  weekKey: string; // ISO week start (Mon), 'YYYY-MM-DD'
  label: string;   // short label for X axis
  minutes: number;
}

interface Props {
  data: WeeklyDataPoint[];
  height?: number;
}

function formatMinutes(v: number): string {
  if (v < 60) return `${Math.round(v)}m`;
  const h = Math.floor(v / 60);
  const m = Math.round(v % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function WeeklyStudyChart({ data, height = 200 }: Props) {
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
        <Bar
          dataKey="minutes"
          fill="var(--color-primary)"
          opacity={0.8}
          radius={[4, 4, 0, 0]}
          maxBarSize={48}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
