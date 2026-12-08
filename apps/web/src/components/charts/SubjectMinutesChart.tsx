'use client';

/**
 * SubjectMinutesChart — Recharts BarChart of study minutes per subject.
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
  Cell,
} from 'recharts';

// A small palette of CSS-variable-based colours for per-subject bars.
const PALETTE = [
  'var(--color-primary)',
  'var(--color-accent)',
  '#a78bfa',
  '#34d399',
  '#fb923c',
  '#f472b6',
  '#60a5fa',
  '#fbbf24',
];

export interface SubjectDataPoint {
  name: string;
  minutes: number;
}

interface Props {
  data: SubjectDataPoint[];
  height?: number;
}

function formatMinutes(v: number): string {
  if (v < 60) return `${Math.round(v)}m`;
  const h = Math.floor(v / 60);
  const m = Math.round(v % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function SubjectMinutesChart({ data, height = 220 }: Props) {
  if (data.length === 0) return null;

  // Truncate subject names for axis legibility.
  const chartData = data.map((d) => ({
    ...d,
    shortName: d.name.length > 14 ? `${d.name.slice(0, 13)}…` : d.name,
  }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={chartData}
        layout="vertical"
        margin={{ top: 4, right: 48, bottom: 0, left: 8 }}
      >
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--color-border)"
          horizontal={false}
        />
        <XAxis
          type="number"
          tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: number) => `${v}m`}
        />
        <YAxis
          type="category"
          dataKey="shortName"
          width={100}
          tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          formatter={(value, _name, props) => [
            formatMinutes(Number(value)),
            (props.payload as { name: string }).name,
          ] as [string, string]}
          contentStyle={{
            background: 'var(--color-card)',
            border: '1px solid var(--color-border)',
            borderRadius: '8px',
            color: 'var(--color-foreground)',
            fontSize: '12px',
          }}
        />
        <Bar dataKey="minutes" radius={[0, 4, 4, 0]} maxBarSize={28}>
          {chartData.map((entry, index) => (
            <Cell
              key={`cell-${entry.name}`}
              fill={PALETTE[index % PALETTE.length]}
              opacity={0.85}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
