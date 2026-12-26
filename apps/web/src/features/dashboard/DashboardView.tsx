'use client';

import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { BookOpen, CalendarClock, CalendarDays, Flame, Zap } from 'lucide-react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { QUALIFYING_MINUTES } from '@studyquest/shared';
import { DailyStudyChart } from '@/components/charts/DailyStudyChart';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { formatDay, formatMinutes } from '@/lib/calculations/format';
import type { Exam } from '@/lib/db';
import { useDashboard, type DashboardData } from './hooks/useDashboard';

const CARD = 'rounded-xl border border-border bg-card p-5 shadow-sm';

function days(count: number): string {
  return count === 1 ? '1 day' : `${count} days`;
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className={`flex items-start gap-4 ${CARD}`}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
      </div>
      <dl className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="mt-0.5 text-2xl font-bold text-foreground">{value}</dd>
        <dd className="text-xs text-muted-foreground">{detail}</dd>
      </dl>
    </div>
  );
}

function TodayProgress({ minutes, percent }: { minutes: number; percent: number }) {
  const goal = formatMinutes(QUALIFYING_MINUTES);
  return (
    <section className={CARD}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-sm font-semibold text-foreground">Today&apos;s study goal</h2>
        <span className="text-sm font-medium text-muted-foreground">
          {formatMinutes(minutes)} of {goal}
        </span>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${formatMinutes(minutes)} of ${goal}`}
        aria-label="Progress towards the daily goal"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {minutes >= QUALIFYING_MINUTES
          ? 'Goal reached. Today counts towards your streak.'
          : `${formatMinutes(QUALIFYING_MINUTES - minutes)} to go until today counts towards your streak.`}
      </p>
    </section>
  );
}

function NextExam({ exam, today }: { exam: Exam; today: string }) {
  const daysLeft = differenceInCalendarDays(
    parseISO(exam.examDateLocal),
    parseISO(today),
  );
  return (
    <section className={`flex items-start gap-4 ${CARD}`}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <CalendarClock className="h-5 w-5 text-primary" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <h2 className="text-sm text-muted-foreground">Next exam</h2>
        <p className="mt-0.5 break-words font-semibold text-foreground">{exam.title}</p>
        <p className="text-sm text-muted-foreground">
          {formatDay(exam.examDateLocal)}, in {days(daysLeft)}
        </p>
      </div>
    </section>
  );
}

function NoSessionsYet() {
  return (
    <EmptyState
      icon={BookOpen}
      title="No study sessions yet"
      description="Run the focus timer or enter a session you already finished. Your study time, streak and XP will show up here. If you have a backup from another device or browser, restore it in Settings."
      action={
        <>
          <Link href="/focus" className={buttonClass()}>
            Start the focus timer
          </Link>
          <Link href="/sessions" className={buttonClass('secondary')}>
            Add your first session
          </Link>
        </>
      }
    />
  );
}

function Statistics({ data }: { data: DashboardData }) {
  return (
    <>
      <TodayProgress minutes={data.todayMinutes} percent={data.progressPct} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={Flame}
          label="Current streak"
          value={days(data.currentStreak)}
          detail={`Longest: ${days(data.longestStreak)}`}
        />
        <StatCard
          icon={Zap}
          label="Total XP"
          value={data.totalXp.toLocaleString('en-US')}
          detail="From goal days and 7-day streaks"
        />
        <StatCard
          icon={CalendarDays}
          label="Past week"
          value={formatMinutes(data.last7DaysMinutes)}
          detail="Studied in the last 7 days"
        />
      </div>

      <section className={CARD}>
        <h2 className="mb-4 text-sm font-semibold text-foreground">Last 7 days</h2>
        <DailyStudyChart
          label="Study time per day, last 7 days"
          days={data.last7Days}
          height={190}
        />
      </section>
    </>
  );
}

export function DashboardView() {
  const { data, loading, error, retry } = useDashboard();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
      {loading && <LoadingSkeleton label="Loading your dashboard" rows={4} />}
      {error && <ErrorState message={error} onRetry={retry} />}
      {data && (
        <>
          {data.hasSessions ? <Statistics data={data} /> : <NoSessionsYet />}
          {data.nextExam && <NextExam exam={data.nextExam} today={data.today} />}
        </>
      )}
    </div>
  );
}
