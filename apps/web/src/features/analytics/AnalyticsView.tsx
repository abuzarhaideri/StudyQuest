'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { TrendingUp } from 'lucide-react';
import { DailyStudyChart } from '@/components/charts/DailyStudyChart';
import { SubjectMinutesList } from '@/components/charts/SubjectMinutesList';
import { WeeklyStudyChart } from '@/components/charts/WeeklyStudyChart';
import { YearGridChart } from '@/components/charts/YearGridChart';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { buttonClass, pillClass } from '@/components/ui/buttonStyles';
import { colorOfGroup, subjectColors } from '@/features/subjects/subjectColors';
import type { AnalyticsData, DateRangeOption } from '@/lib/calculations/analytics';
import { formatDay, formatMinutes } from '@/lib/calculations/format';
import type { Subject } from '@/lib/db/schema';
import { CheckpointOverview } from './CheckpointOverview';
import { ExportButton } from './ExportButton';
import { useAnalytics } from './hooks/useAnalytics';

const RANGES: { value: DateRangeOption; button: string; label: string }[] = [
  { value: '7d', button: '7 days', label: 'last 7 days' },
  { value: '30d', button: '30 days', label: 'last 30 days' },
  { value: '90d', button: '90 days', label: 'last 90 days' },
  { value: 'all', button: 'All', label: 'all time' },
];

const HEADING = 'text-lg font-semibold tracking-tight';

function RangePicker({
  value,
  onChange,
}: {
  value: DateRangeOption;
  onChange: (range: DateRangeOption) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Date range">
      {RANGES.map((range) => (
        <button
          key={range.value}
          type="button"
          onClick={() => onChange(range.value)}
          aria-pressed={value === range.value}
          className={pillClass(value === range.value)}
        >
          {range.button}
        </button>
      ))}
    </div>
  );
}

function StudyTime({
  data,
  subjects,
  rangeLabel,
}: {
  data: AnalyticsData;
  subjects: readonly Subject[];
  rangeLabel: string;
}) {
  const colors = useMemo(() => subjectColors(subjects), [subjects]);
  return (
    <div className="space-y-5">
      {data.reviewDays.length > 0 && (
        <Card
          id="review"
          level={3}
          title="Days to review"
          description="More than 24 hours were recorded on these days, so some sessions are probably wrong or entered twice. Totals count overlapping time once."
        >
          <ul className="space-y-1 text-sm">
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
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,5fr)]">
        <Card id="by-subject" level={3} title="By subject">
          <SubjectMinutesList
            subjects={data.subjects}
            colorOf={(key) => colorOfGroup(key, colors)}
          />
        </Card>
        <Card id="per-day" level={3} title="Per day">
          <DailyStudyChart
            label={`Study time per day, ${rangeLabel}`}
            days={data.daily}
          />
        </Card>
      </div>
      <Card
        id="per-week"
        level={3}
        title="Per week"
        description="Weeks start on Monday. Only days inside the date range are counted."
      >
        <WeeklyStudyChart
          label={`Study time per week, ${rangeLabel}`}
          weeks={data.weekly}
        />
      </Card>
    </div>
  );
}

export function AnalyticsView() {
  const analysis = useAnalytics();
  const { dateRange, setDateRange, analytics, year, loading, error, retry } = analysis;
  const rangeLabel = RANGES.find(({ value }) => value === dateRange)?.label ?? '';
  const total = analytics?.daily.reduce((sum, { minutes }) => sum + minutes, 0) ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Everything here is counted on this device and stays on it."
        actions={<ExportButton />}
      />

      {loading && <LoadingSkeleton label="Loading your analytics" rows={4} />}
      {error && <ErrorState message={error} onRetry={retry} />}
      {!loading && !error && (
        <div className="space-y-8">
          {year && (
            <Card
              id="past-year"
              title="Past year"
              actions={
                <span className="text-sm text-muted-foreground">
                  {year.goalDays === 1 ? '1 goal day' : `${year.goalDays} goal days`}
                </span>
              }
            >
              <YearGridChart grid={year} />
            </Card>
          )}
          <section aria-labelledby="study-time-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h2 id="study-time-heading" className={HEADING}>
                {analytics ? `${formatMinutes(total)}, ${rangeLabel}` : 'Study time'}
              </h2>
              {year && <RangePicker value={dateRange} onChange={setDateRange} />}
            </div>
            {analytics ? (
              <StudyTime
                data={analytics}
                subjects={analysis.subjects}
                rangeLabel={rangeLabel}
              />
            ) : (
              <EmptyState
                icon={TrendingUp}
                title={year ? `No study time in the ${rangeLabel}` : 'No study time yet'}
                description={
                  year
                    ? 'Pick a longer date range or record a study session.'
                    : 'Your charts appear here once you have recorded a study session.'
                }
                action={
                  <Link href="/sessions" className={buttonClass()}>
                    Add a session
                  </Link>
                }
              />
            )}
          </section>
          <section aria-labelledby="checkpoints-heading" className="space-y-4">
            <h2 id="checkpoints-heading" className={HEADING}>
              Topic checkpoints
            </h2>
            <CheckpointOverview progress={analysis.progress} />
          </section>
        </div>
      )}
    </div>
  );
}
