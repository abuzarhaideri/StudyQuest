'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMinutes } from '@/lib/calculations/format';

export interface MinutesPoint {
  key: string;
  /** Short text on the axis. */
  tick: string;
  /** Full date for the tooltip and the table. */
  title: string;
  minutes: number;
}

interface MinutesChartProps {
  /** What the chart shows, e.g. "Study time per day, last 30 days". */
  label: string;
  /** Table heading for the first column. */
  unit: string;
  points: MinutesPoint[];
  /** Daily goal: draws a line and tells bars that reach it apart from bars that do not. */
  goalMinutes?: number;
  height?: number;
}

const TICK_STEPS = [15, 30, 60, 120, 180, 360, 600, 1200, 2400, 4800];
const AXIS_TEXT = { fontSize: 12, fill: 'var(--color-muted-foreground)' };

/** Round values from 0 to just above `max`, at most six of them. */
function axisTicks(max: number): number[] {
  const step = TICK_STEPS.find((candidate) => max / candidate <= 5) ?? max;
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

function describe(label: string, points: MinutesPoint[]): string {
  const total = points.reduce((sum, { minutes }) => sum + minutes, 0);
  const highest = points.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  return `${label}. Total ${formatMinutes(total)}, highest ${formatMinutes(highest.minutes)} on ${highest.title}.`;
}

function DataTable({ label, unit, points, goalMinutes }: MinutesChartProps) {
  return (
    <div
      className="relative mt-2 max-h-72 overflow-y-auto rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
      role="region"
      aria-label={`${label}, table`}
      tabIndex={0}
    >
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{label}</caption>
        <thead className="sticky top-0 bg-card text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">
              {unit}
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Study time
            </th>
            {goalMinutes !== undefined && (
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Goal reached
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {points.map(({ key, title, minutes }) => (
            <tr key={key}>
              <th scope="row" className="px-3 py-1.5 font-normal text-foreground">
                {title}
              </th>
              <td className="px-3 py-1.5 text-right tabular-nums text-foreground">
                {formatMinutes(minutes)}
              </td>
              {goalMinutes !== undefined && (
                <td className="px-3 py-1.5 text-right text-foreground">
                  {minutes >= goalMinutes ? 'Yes' : 'No'}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Column chart of study minutes with a text summary as its accessible name and a
 * table with every value (7.1, 7.6). The accent colour is too pale on white, hence
 * the darker step for the light theme.
 */
export function MinutesChart(props: MinutesChartProps) {
  const { label, points, goalMinutes, height = 220 } = props;
  const [tableOpen, setTableOpen] = useState(false);
  if (points.length === 0) return null;

  const ticks = axisTicks(
    Math.max(goalMinutes ?? 0, ...points.map(({ minutes }) => minutes)),
  );
  const pointOf = (key: unknown) => points.find((point) => point.key === key);
  const barColor = (minutes: number) =>
    goalMinutes === undefined || minutes >= goalMinutes
      ? 'var(--color-primary)'
      : 'var(--chart-below-goal)';

  return (
    <figure className="[--chart-below-goal:#0891b2] dark:[--chart-below-goal:var(--color-accent)]">
      <div role="img" aria-label={describe(label, points)}>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={points}
            margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            <CartesianGrid stroke="var(--color-border)" vertical={false} />
            <XAxis
              dataKey="key"
              tickFormatter={(key) => pointOf(key)?.tick ?? ''}
              tick={AXIS_TEXT}
              axisLine={false}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={12}
            />
            <YAxis
              tick={AXIS_TEXT}
              axisLine={false}
              tickLine={false}
              tickFormatter={formatMinutes}
              ticks={ticks}
              domain={[0, ticks[ticks.length - 1] ?? 0]}
              width={52}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-muted)', opacity: 0.5 }}
              formatter={(value) => [formatMinutes(Number(value)), 'Study time']}
              labelFormatter={(key) => pointOf(key)?.title ?? ''}
              contentStyle={{
                background: 'var(--color-card)',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                fontSize: '12px',
              }}
              labelStyle={{ color: 'var(--color-muted-foreground)' }}
              itemStyle={{ color: 'var(--color-foreground)' }}
            />
            <Bar
              dataKey="minutes"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            >
              {points.map(({ key, minutes }) => (
                <Cell key={key} fill={barColor(minutes)} />
              ))}
            </Bar>
            {goalMinutes !== undefined && (
              <ReferenceLine
                y={goalMinutes}
                stroke="var(--color-muted-foreground)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {goalMinutes !== undefined && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <span
              className="w-5 border-t-2 border-dashed border-muted-foreground"
              aria-hidden="true"
            />
            Daily goal ({formatMinutes(goalMinutes)})
          </li>
          {[
            { text: 'Goal reached', color: barColor(goalMinutes) },
            { text: 'Below the goal', color: barColor(0) },
          ].map(({ text, color }) => (
            <li key={text} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ background: color }}
                aria-hidden="true"
              />
              {text}
            </li>
          ))}
        </ul>
      )}

      <details
        className="mt-3 text-sm"
        onToggle={(event) => setTableOpen(event.currentTarget.open)}
      >
        <summary className="w-fit cursor-pointer rounded text-xs font-medium text-muted-foreground hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary">
          Show as table
        </summary>
        {/* Rendered on demand: "all time" can be a thousand rows. */}
        {tableOpen && <DataTable {...props} />}
      </details>
    </figure>
  );
}
