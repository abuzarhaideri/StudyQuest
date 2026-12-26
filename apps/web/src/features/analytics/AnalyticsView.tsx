'use client';

import Link from 'next/link';
import { TrendingUp } from 'lucide-react';
import { DailyStudyChart } from '@/components/charts/DailyStudyChart';
import { SubjectMinutesList } from '@/components/charts/SubjectMinutesList';
import { WeeklyStudyChart } from '@/components/charts/WeeklyStudyChart';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { AnalyticsData, DateRangeOption } from '@/lib/calculations/analytics';
import { formatDay, formatMinutes } from '@/lib/calculations/format';
import { CheckpointOverview } from './CheckpointOverview';
import { ExportButton } from './ExportButton';
import { useAnalytics } from './hooks/useAnalytics';

const RANGES: { value: DateRangeOption; button: string; label: string }[] = [
  { value: '7d', button: '7d', label: 'last 7 days' },
  { value: '30d', button: '30d', label: 'last 30 days' },
  { value: '90d', button: '90d', label: 'last 90 days' },
  { value: 'all', button: 'All', label: 'all time' },
];

function Card({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function RangePicker({
  value,
  onChange,
}: {
  value: DateRangeOption;
  onChange: (range: DateRangeOption) => void;
}) {
  return (
    <div
      className="flex rounded-lg border border-border bg-card p-1"
      role="group"
      aria-label="Date range"
    >
      {RANGES.map((range) => (
        <button
          key={range.value}
          type="button"
          onClick={() => onChange(range.value)}
          aria-pressed={value === range.value}
          className={`min-h-8 rounded-md px-3 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-card ${
            value === range.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          {range.button}
        </button>
      ))}
    </div>
  );
}

function StudyTime({ data, rangeLabel }: { data: AnalyticsData; rangeLabel: string }) {
  return (
    <>
      {data.reviewDays.length > 0 && (
        <Card
          title="Days to review"
          hint="More than 24 hours were recorded on these days, so some sessions are probably wrong or entered twice. Totals count overlapping time once."
        >
          <ul className="space-y-1 text-sm text-foreground">
            {data.reviewDays.map(({ day, recordedMinutes }) => (
              <li key={day}>
                {formatDay(day, { month: 'short', day: 'numeric', year: 'numeric' })}:{' '}
                {formatMinutes(recordedMinutes)} recorded
              </li>
            ))}
          </ul>
          <Link href="/sessions" className={`mt-4 ${buttonClass('secondary')}`}>
            Check your sessions
          </Link>
        </Card>
      )}
      <Card title={`Study time per day, ${rangeLabel}`}>
        <DailyStudyChart label={`Study time per day, ${rangeLabel}`} days={data.daily} />
      </Card>
      <Card
        title={`Study time per week, ${rangeLabel}`}
        hint="Weeks start on Monday. Only days inside the date range are counted."
      >
        <WeeklyStudyChart
          label={`Study time per week, ${rangeLabel}`}
          weeks={data.weekly}
        />
      </Card>
      <Card title={`Study time by subject, ${rangeLabel}`}>
        <SubjectMinutesList subjects={data.subjects} />
      </Card>
    </>
  );
}

export function AnalyticsView() {
  const { dateRange, setDateRange, analytics, progress, loading, error, retry } =
    useAnalytics();
  const rangeLabel = RANGES.find(({ value }) => value === dateRange)?.label ?? '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-foreground">Analytics</h1>
        <div className="flex flex-wrap items-start gap-3">
          <RangePicker value={dateRange} onChange={setDateRange} />
          <ExportButton />
        </div>
      </div>

      {loading && <LoadingSkeleton label="Loading your analytics" rows={4} />}
      {error && <ErrorState message={error} onRetry={retry} />}
      {!loading && !error && (
        <>
          {analytics ? (
            <StudyTime data={analytics} rangeLabel={rangeLabel} />
          ) : (
            <EmptyState
              icon={TrendingUp}
              title={`No study time: ${rangeLabel}`}
              description={
                dateRange === 'all'
                  ? 'Your charts appear here once you have recorded a study session.'
                  : 'Pick a longer date range or record a study session.'
              }
              action={
                <Link href="/sessions" className={buttonClass()}>
                  Add a session
                </Link>
              }
            />
          )}
          <Card title="Topic checkpoints">
            <CheckpointOverview progress={progress} />
          </Card>
        </>
      )}
    </div>
  );
}
