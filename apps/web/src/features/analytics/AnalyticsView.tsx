'use client';

/**
 * AnalyticsView — personal analytics with charts and CSV export.
 *
 * Requirements: 7.1, 7.2, 7.3, 7.5, 7.6, 7.7.
 */

import { Download, RefreshCw, TrendingUp } from 'lucide-react';
import { sessionsByRange } from '@/lib/db/sessions';
import { listSubjects } from '@/lib/db/subjects';
import { exportSessionsToCsv, downloadCsv } from '@/lib/calculations/csvExport';
import { getDb } from '@/lib/db/db';
import {
  DATE_RANGE_LABELS,
  type DateRangeOption,
  useAnalytics,
} from './hooks/useAnalytics';
import { DailyStudyChart, type DailyDataPoint } from '@/components/charts/DailyStudyChart';
import { WeeklyStudyChart, type WeeklyDataPoint } from '@/components/charts/WeeklyStudyChart';
import { SubjectMinutesChart } from '@/components/charts/SubjectMinutesChart';

// ── Helpers ───────────────────────────────────────────────────────────────

function shortDate(dayKey: string): string {
  const [, m, d] = dayKey.split('-') as [string, string, string];
  return `${m}/${d}`;
}

function shortWeek(weekKey: string): string {
  const [, m, d] = weekKey.split('-') as [string, string, string];
  return `W ${m}/${d}`;
}

function formatMinutes(v: number): string {
  if (v < 60) return `${Math.round(v)}m`;
  const h = Math.floor(v / 60);
  const m = Math.round(v % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

// ── Skeleton ──────────────────────────────────────────────────────────────

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-muted ${className}`} />;
}

// ── Empty state ───────────────────────────────────────────────────────────

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
      No data for {label}
    </div>
  );
}

// ── Main view ─────────────────────────────────────────────────────────────

export function AnalyticsView() {
  const { dateRange, setDateRange, data, loading, error, reload } =
    useAnalytics();

  // Build chart data arrays from the maps.
  const dailyChartData: DailyDataPoint[] =
    data
      ? [...data.dailyMinutes.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([dayKey, minutes]) => ({
            dayKey,
            label: shortDate(dayKey),
            minutes,
          }))
      : [];

  const weeklyChartData: WeeklyDataPoint[] =
    data
      ? [...data.weeklyMinutes.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([weekKey, minutes]) => ({
            weekKey,
            label: shortWeek(weekKey),
            minutes,
          }))
      : [];

  const subjectChartData =
    data?.perSubjectMinutes.map((s) => ({
      name: s.name,
      minutes: s.minutes,
    })) ?? [];

  const rangeLabel = DATE_RANGE_LABELS[dateRange];
  const hasData = data && data.dailyMinutes.size > 0;

  async function handleExport() {
    const db = getDb();
    const [sessions, subjects] = await Promise.all([
      sessionsByRange(db, {}),
      listSubjects(db),
    ]);
    const csv = exportSessionsToCsv(sessions, subjects);
    const now = new Date().toISOString().split('T')[0] ?? 'export';
    downloadCsv(`studyquest-sessions-${now}.csv`, csv);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
          <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
          Analytics
        </h1>

        <div className="flex items-center gap-2">
          {/* Date range selector */}
          <div
            className="flex rounded-lg border border-border bg-card p-1"
            role="group"
            aria-label="Date range"
          >
            {(
              Object.keys(DATE_RANGE_LABELS) as DateRangeOption[]
            ).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDateRange(opt)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary ${
                  dateRange === opt
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
                aria-pressed={dateRange === opt}
              >
                {opt === 'all' ? 'All' : opt}
              </button>
            ))}
          </div>

          {/* CSV export */}
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary"
            aria-label="Download CSV export"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="space-y-4">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      )}

      {/* Error */}
      {!loading && error && (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-8 text-center shadow-sm"
        >
          <p className="mb-4 font-medium text-foreground">
            Failed to load analytics.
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
      )}

      {/* Empty state */}
      {!loading && !error && !hasData && (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center shadow-sm">
          <TrendingUp
            className="mx-auto mb-3 h-12 w-12 text-muted-foreground/40"
            aria-hidden="true"
          />
          <p className="font-semibold text-foreground">No data for {rangeLabel}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Start adding study sessions to see your analytics here.
          </p>
        </div>
      )}

      {/* Charts */}
      {!loading && !error && hasData && (
        <>
          {/* Daily study chart */}
          <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="mb-4 text-sm font-semibold text-foreground">
              Daily Study Minutes — {rangeLabel}
            </h2>
            {dailyChartData.length > 0 ? (
              <DailyStudyChart data={dailyChartData} height={220} />
            ) : (
              <EmptyState label={rangeLabel} />
            )}
          </section>

          {/* Weekly study chart */}
          <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="mb-4 text-sm font-semibold text-foreground">
              Weekly Study Minutes — {rangeLabel}
            </h2>
            {weeklyChartData.length > 0 ? (
              <WeeklyStudyChart data={weeklyChartData} height={220} />
            ) : (
              <EmptyState label={rangeLabel} />
            )}
          </section>

          {/* Per-subject chart */}
          <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="mb-4 text-sm font-semibold text-foreground">
              Study Time by Subject
            </h2>
            {subjectChartData.length > 0 ? (
              <SubjectMinutesChart data={subjectChartData} height={220} />
            ) : (
              <EmptyState label="subjects" />
            )}
          </section>

          {/* Sanity flags */}
          {data.sanityFlags.size > 0 && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-foreground">
                Data Sanity Flags
              </h2>
              <p className="mb-3 text-xs text-muted-foreground">
                These days exceeded 1 440 minutes of recorded study time and
                may contain duplicate or erroneous sessions.
              </p>
              <ul className="space-y-1">
                {[...data.sanityFlags].sort().map((day) => (
                  <li key={day} className="text-xs font-mono text-primary">
                    {day} — raw total &gt; 1440 min
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Per-subject minutes summary */}
          {data.perSubjectMinutes.length > 0 && (
            <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <h2 className="mb-4 text-sm font-semibold text-foreground">
                Subject Breakdown
              </h2>
              <ul className="divide-y divide-border">
                {data.perSubjectMinutes.map((s) => (
                  <li
                    key={s.subjectId}
                    className="flex items-center justify-between py-2 text-sm"
                  >
                    <span className="truncate text-foreground">{s.name}</span>
                    <span className="ml-4 shrink-0 font-mono text-muted-foreground">
                      {formatMinutes(s.minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
