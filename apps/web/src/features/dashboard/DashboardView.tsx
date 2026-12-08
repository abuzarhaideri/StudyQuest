'use client';

/**
 * DashboardView — the home-page dashboard.
 *
 * Shows:
 *  - Today's study progress toward the 360-minute qualifying threshold.
 *  - 7-day study bar chart (Recharts).
 *  - Current streak, longest streak and total XP.
 *  - Next upcoming exam with days-until countdown.
 *
 * Requirements: 2.1–2.6; Design §Dashboard.
 */

import Link from 'next/link';
import {
  Award,
  BookOpen,
  CalendarClock,
  Flame,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { differenceInCalendarDays } from 'date-fns';
import { QUALIFYING_MINUTES } from '@studyquest/shared';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useDashboard } from './hooks/useDashboard';

// ── small helper ──────────────────────────────────────────────────────────

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function shortDay(dayKey: string): string {
  // dayKey: YYYY-MM-DD → 3-letter abbreviated day name
  const [y, mo, d] = dayKey.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

// ── Skeleton ──────────────────────────────────────────────────────────────

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-muted ${className}`} />;
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
}

function StatCard({ icon, label, value, sub }: StatCardProps) {
  return (
    <div className="flex items-start gap-4 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        <p className="mt-0.5 text-2xl font-bold text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

// ── Progress bar ──────────────────────────────────────────────────────────

function TodayProgress({
  minutes,
  pct,
}: {
  minutes: number;
  pct: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-foreground">
          Today's Study Goal
        </span>
        <span className="text-sm font-medium text-muted-foreground">
          {formatMinutes(minutes)} / {formatMinutes(QUALIFYING_MINUTES)}
        </span>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${Math.round(pct)}% of daily goal`}
      >
        <div
          className="h-full rounded-full bg-primary transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {pct >= 100
          ? '🎉 Qualifying day reached!'
          : `${formatMinutes(QUALIFYING_MINUTES - minutes)} remaining to qualify`}
      </p>
    </div>
  );
}

// ── 7-day bar chart ───────────────────────────────────────────────────────

interface BarEntry {
  dayKey: string;
  label: string;
  minutes: number;
}

function SevenDayChart({ days }: { days: { dayKey: string; minutes: number }[] }) {
  const data: BarEntry[] = days.map((d) => ({
    ...d,
    label: shortDay(d.dayKey),
  }));

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-foreground">
        Last 7 Days
      </h2>
      <ResponsiveContainer width="100%" height={160}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => `${v}m`}
          />
          <Tooltip
            formatter={(value) => [formatMinutes(Number(value)), 'Study time'] as [string, string]}
            labelFormatter={(label) => `Day: ${String(label)}`}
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
      <p className="mt-1 text-xs text-muted-foreground">
        Purple bars = qualifying day (≥360 min)
      </p>
    </div>
  );
}

// ── Exam card ─────────────────────────────────────────────────────────────

function ExamCard({ exam }: { exam: { title: string; examDateLocal: string } }) {
  const today = new Date();
  const [y, m, d] = exam.examDateLocal.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const examDate = new Date(y, m - 1, d);
  const daysUntil = differenceInCalendarDays(examDate, today);

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <CalendarClock className="h-5 w-5 text-primary" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Next Exam
          </p>
          <p className="mt-0.5 truncate font-semibold text-foreground">
            {exam.title}
          </p>
          <p className="text-sm text-muted-foreground">
            {exam.examDateLocal} &middot;{' '}
            <span
              className={
                daysUntil <= 7 ? 'font-semibold text-primary' : ''
              }
            >
              {daysUntil === 0
                ? 'Today!'
                : daysUntil === 1
                  ? '1 day away'
                  : `${daysUntil} days away`}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Main view ─────────────────────────────────────────────────────────────

export function DashboardView() {
  const { data, loading, error, reload } = useDashboard();

  if (loading) {
    return <LoadingSkeleton />;
  }

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-border bg-card p-8 text-center shadow-sm"
      >
        <p className="mb-4 font-medium text-foreground">
          Failed to load dashboard data.
        </p>
        <p className="mb-6 text-sm text-muted-foreground">{error}</p>
        <button
          type="button"
          onClick={() => void reload()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  // No data or no sessions yet.
  if (!data || (data.todayMinutes === 0 && data.last7Days.every((d) => d.minutes === 0) && !data.nextExam && data.currentStreak === 0)) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center shadow-sm">
        <div className="mb-4 flex justify-center">
          <BookOpen className="h-14 w-14 text-muted-foreground/40" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-bold text-foreground">
          No study sessions yet.
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Add your first session to start tracking your progress.
        </p>
        <Link
          href="/sessions"
          className="mt-6 inline-block rounded-lg bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          Add your first session
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Today progress */}
      <TodayProgress minutes={data.todayMinutes} pct={data.progressPct} />

      {/* Stat cards row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={<Flame className="h-5 w-5 text-primary" aria-hidden="true" />}
          label="Current Streak"
          value={`${data.currentStreak}d`}
          sub={`Longest: ${data.longestStreak}d`}
        />
        <StatCard
          icon={<Zap className="h-5 w-5 text-primary" aria-hidden="true" />}
          label="Total XP"
          value={data.totalXp}
          sub="From qualifying days"
        />
        <StatCard
          icon={<Award className="h-5 w-5 text-primary" aria-hidden="true" />}
          label="Today"
          value={formatMinutes(data.todayMinutes)}
          sub={`Goal: ${formatMinutes(QUALIFYING_MINUTES)}`}
        />
      </div>

      {/* 7-day bar chart */}
      <SevenDayChart days={data.last7Days} />

      {/* Next exam */}
      {data.nextExam && <ExamCard exam={data.nextExam} />}
    </div>
  );
}
