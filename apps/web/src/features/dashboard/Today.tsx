import Link from 'next/link';
import { Play, Timer } from 'lucide-react';
import { QUALIFYING_MINUTES, isQualifyingDay } from '@studyquest/shared';
import { CARD, Card } from '@/components/ui/Card';
import { TEXT_LINK, buttonClass } from '@/components/ui/buttonStyles';
import { subjectPath, toFragment } from '@/features/subjects/topicAddress';
import type { DashboardStats } from '@/lib/calculations/dashboard';
import {
  formatDay,
  formatMinutes,
  formatMinutesShort,
  formatRecentDay,
} from '@/lib/calculations/format';
import type { StudyBlock } from '@/lib/calculations/studyBlocks';
import { useTimerStatus } from '@/lib/pwa/useTimerStatus';
import type { DashboardData } from './hooks/useDashboard';

const GOAL = formatMinutes(QUALIFYING_MINUTES);

/** What today's study time means for the streak, and the XP so far. */
function Outlook({
  stats: { todayMinutes, currentStreak, totalXp },
}: {
  stats: DashboardStats;
}) {
  const left = formatMinutes(QUALIFYING_MINUTES - todayMinutes);
  return (
    <p className="text-sm text-muted-foreground">
      {isQualifyingDay(todayMinutes)
        ? 'Goal reached. Today counts.'
        : `${left} more ${currentStreak > 0 ? 'keeps your' : 'starts a'} streak.`}{' '}
      <span className="whitespace-nowrap">
        {totalXp.toLocaleString('en-US')} XP so far.
      </span>
    </p>
  );
}

function Block({
  block: { parts, minutesLeft },
  number,
  current,
}: {
  block: StudyBlock;
  number: number;
  /** The first unfinished block. */
  current: boolean;
}) {
  const names = [...new Set(parts.map(({ name }) => name))].join(', ');
  return (
    <li className="min-w-0">
      <span
        aria-hidden="true"
        className="block h-3 overflow-hidden rounded bg-muted forced-color-adjust-none forced-colors:border"
      >
        <span
          className="block h-full bg-primary"
          style={{ width: `${parts.reduce((sum, { percent }) => sum + percent, 0)}%` }}
        />
      </span>
      <span className={`mt-2 block text-sm ${current ? 'font-semibold' : 'font-medium'}`}>
        Block {number}
      </span>
      <span className="block truncate text-[0.8125rem] leading-snug text-muted-foreground sm:text-sm">
        {minutesLeft === 0 || !current ? names || formatMinutes(minutesLeft) : ''}
        {current && `${formatMinutes(minutesLeft)} left`}
      </span>
    </li>
  );
}

/** The daily goal in blocks, and what to study in the next one (2.1). */
export function TodayCard({ data }: { data: DashboardData }) {
  const { todayMinutes, progressPct, blocks, next, today } = data;
  const amount = `${formatMinutes(todayMinutes)} of ${GOAL}`;
  const done = blocks.finished === blocks.blocks.length;
  const timer = useTimerStatus();
  const timerOpen = timer === 'running' || timer === 'paused';
  let startLabel = done ? 'Study more' : `Start block ${blocks.finished + 1}`;
  if (timerOpen) startLabel = 'Open timer';
  return (
    <section aria-labelledby="today-heading" className={`flex min-w-0 flex-col ${CARD}`}>
      <div className="flex-1 space-y-4 px-5 pb-5 pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2
            id="today-heading"
            className="text-lg font-semibold leading-snug tracking-tight"
          >
            {blocks.finished} of {blocks.blocks.length} blocks done today
          </h2>
          <span className="text-[0.9375rem] text-muted-foreground">{amount}</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={amount}
          aria-label="Progress towards the daily goal"
          className="sr-only"
        />
        <ol className="grid grid-cols-4 gap-2 sm:gap-3">
          {blocks.blocks.map((block, index) => (
            <Block
              key={index}
              block={block}
              number={index + 1}
              current={index === blocks.finished}
            />
          ))}
        </ol>
        <Outlook stats={data} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-5 py-4">
        <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {timerOpen ? (
            <span className="text-[0.9375rem] text-foreground">
              {timer === 'running'
                ? 'Your focus timer is running.'
                : 'Your focus timer is paused.'}
            </span>
          ) : next ? (
            <>
              <span className="block text-[0.9375rem] text-foreground">
                Study next:{' '}
                <Link
                  href={subjectPath(next.subject.id, next.topic.id)}
                  className={TEXT_LINK}
                >
                  {next.topic.name}
                </Link>
              </span>
              {next.subject.name},{' '}
              {next.lastDay === null
                ? 'not studied yet'
                : `last studied ${formatRecentDay(next.lastDay, today).replace(/^(Today|Yesterday)$/, (word) => word.toLowerCase())}`}
            </>
          ) : (
            'A block is 90 minutes of anything. Take it in one piece or in several.'
          )}
        </p>
        <Link
          href={
            next && !timerOpen
              ? `/focus#${toFragment({ subjectId: next.subject.id, topicId: next.topic.id })}`
              : '/focus'
          }
          className={`${buttonClass()} max-sm:w-full`}
        >
          {timerOpen ? (
            <Timer className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          )}
          {startLabel}
        </Link>
      </div>
    </section>
  );
}

/** Study time of each of the last seven days (2.2). */
export function LastDays({ last7Days, today }: DashboardStats) {
  const longest = Math.max(
    QUALIFYING_MINUTES,
    ...last7Days.map(({ minutes }) => minutes),
  );
  const total = last7Days.reduce((sum, { minutes }) => sum + minutes, 0);
  return (
    <Card
      id="last-days"
      title="Last 7 days"
      actions={
        <span className="text-sm text-muted-foreground">{formatMinutes(total)}</span>
      }
      className="flex flex-col [&>div:last-child]:flex-1"
    >
      <ul
        aria-label="Last 7 days"
        className="grid h-full min-h-36 grid-cols-7 gap-2 text-center text-[0.8125rem] tabular-nums text-muted-foreground"
      >
        {last7Days.map(({ day, minutes }) => {
          const goal = isQualifyingDay(minutes);
          return (
            <li key={day} className="flex flex-col">
              <span className="sr-only">
                {day === today ? 'Today' : formatDay(day, { weekday: 'long' })}:{' '}
                {formatMinutes(minutes)}
              </span>
              <span aria-hidden="true" className="flex flex-1 flex-col gap-2">
                <span className={goal ? 'font-semibold text-foreground' : undefined}>
                  {formatMinutesShort(minutes)}
                </span>
                <span className="relative mx-auto w-full max-w-7 flex-1 overflow-hidden rounded-md bg-muted forced-color-adjust-none">
                  <span
                    className={`absolute inset-x-0 bottom-0 rounded-md ${goal ? 'bg-level-3' : 'bg-level-2'}`}
                    style={{ height: `${(minutes / longest) * 100}%` }}
                  />
                </span>
                <span
                  className={day === today ? 'font-semibold text-foreground' : undefined}
                >
                  {formatDay(day, { weekday: 'narrow' })}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
