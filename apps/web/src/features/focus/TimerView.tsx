'use client';

/**
 * Focus timer page: preset selection, countdown, and what happens to the
 * session once the countdown ends (Requirements 5.1-5.8, 3.9, 11.3).
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Loader2, Pause, Play } from 'lucide-react';
import {
  QUALIFYING_MINUTES,
  TIMER_PRESETS,
  isQualifyingDay,
  type TimerPreset,
} from '@studyquest/shared';
import { CARD, Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { FIELD_LABEL, RADIO_FOCUS } from '@/components/ui/fieldStyles';
import { TEXT_LINK, buttonClass } from '@/components/ui/buttonStyles';
import { useFragment } from '@/hooks/useFragment';
import { formatDays, formatMinutes } from '@/lib/calculations/format';
import { getDb } from '@/lib/db/db';
import { getPreferences } from '@/lib/db/preferences';
import { DEFAULT_PREFERENCES } from '@/lib/db/schema';
import type { TimerRun } from '@/lib/db/timerState';
import { useSubjectsAndTopics } from '../study/hooks/useSubjectsAndTopics';
import { parseFragment, type TopicAddress } from '../subjects/topicAddress';
import { DayLine } from './DayLine';
import { useTimer, type TimerPhase, type UseTimerResult } from './hooks/useTimer';
import { StudyTarget } from './StudyTarget';
import { useToday, type Today } from './useToday';

const PRIMARY_BUTTON = buttonClass('primary', 'large');
const SECONDARY_BUTTON = buttonClass('secondary', 'large');

/** Milliseconds as MM:SS, rounded up so 00:00 only shows when time is up. */
function formatMmSs(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const minutes = String(Math.floor(totalSec / 60)).padStart(2, '0');
  return `${minutes}:${String(totalSec % 60).padStart(2, '0')}`;
}

/** Spoken on phase changes only; the ticking countdown itself stays silent. */
function announcement(phase: TimerPhase, run: TimerRun | null): string {
  switch (phase) {
    case 'running':
      return `Timer running, ${run?.presetMin ?? 0} minutes.`;
    case 'paused':
      return 'Timer paused.';
    case 'overlap':
      return 'Time is up. This session overlaps another one: choose to keep or discard it.';
    case 'completed':
      return 'Time is up. Your session has been saved.';
    default:
      return '';
  }
}

interface CountdownTitle {
  original: string;
  shown: string;
}

function restoreTitle(title: CountdownTitle | null): void {
  // A navigation may already have set the next page's title: leave that alone.
  if (title !== null && document.title === title.shown) document.title = title.original;
}

/** Shows the countdown in the tab title while a run is active. */
function useCountdownTitle(countdown: string | null): void {
  const current = useRef<CountdownTitle | null>(null);

  useEffect(() => {
    if (countdown === null) {
      restoreTitle(current.current);
      current.current = null;
      return;
    }
    current.current = {
      original: current.current?.original ?? document.title,
      shown: countdown,
    };
    document.title = countdown;
  }, [countdown]);

  useEffect(
    () => () => {
      restoreTitle(current.current);
      current.current = null;
    },
    [],
  );
}

/** Hides the navigation while a run is on the page, so that nothing else asks for attention. */
function useFullScreen(active: boolean): void {
  useLayoutEffect(() => {
    if (!active) return;
    const { dataset } = document.documentElement;
    dataset.fullscreen = '';
    return () => {
      delete dataset.fullscreen;
    };
  }, [active]);
}

function headline(today: Today | null): string {
  if (!today) return 'Focus timer';
  const { minutes, streak } = today;
  if (isQualifyingDay(minutes))
    return `Goal reached with ${formatMinutes(minutes)} today`;
  const left = formatMinutes(QUALIFYING_MINUTES - minutes);
  if (streak === 0) return `${left} left today to start a streak`;
  return `${left} left today to keep your ${formatDays(streak).replace(/ days?$/, '-day')} streak`;
}

export function TimerView() {
  const timer = useTimer();
  const { phase, run, remainingMs } = timer;
  const links = useSubjectsAndTopics();

  const today = useToday();

  const active = phase === 'running' || phase === 'paused';
  useFullScreen(active);
  const time = formatMmSs(remainingMs);
  useCountdownTitle(
    active ? `${time}${phase === 'paused' ? ' (paused)' : ''} — StudyQuest` : null,
  );

  // Replacing one set of controls with another drops keyboard focus; keep it here.
  const sectionRef = useRef<HTMLElement>(null);
  const previousPhase = useRef(phase);
  useEffect(() => {
    const cameFromLoading = previousPhase.current === 'loading';
    previousPhase.current = phase;
    if (!cameFromLoading && document.activeElement === document.body) {
      sectionRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label="Focus timer"
      className="focus:outline-none"
    >
      {phase === 'idle' ? (
        <PageHeader
          title={headline(today)}
          description="Choose how long and what. Everything else disappears while the timer runs."
        />
      ) : (
        <h1 className="sr-only">Focus timer</h1>
      )}
      <p role="status" className="sr-only">
        {announcement(phase, run)}
      </p>

      {phase === 'loading' && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Loading timer…
        </p>
      )}

      {phase === 'unavailable' && (
        <Outcome
          icon={<AlertTriangle className="h-10 w-10 text-danger" />}
          title="Timer unavailable"
        >
          <ErrorText message={timer.error} />
          <button
            type="button"
            onClick={() => void timer.retry()}
            className={PRIMARY_BUTTON}
          >
            Retry
          </button>
        </Outcome>
      )}

      {phase === 'idle' && <TimerSetup timer={timer} links={links} today={today} />}

      {active && run && (
        <Running timer={timer} run={run} time={time} name={linkedNames(run, links)} />
      )}

      {phase === 'saving' && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Saving your session…
        </p>
      )}

      {phase === 'overlap' && run && (
        <Outcome
          icon={<AlertTriangle className="h-10 w-10 text-accent" />}
          title="Keep this session?"
        >
          <div className="w-full max-w-full space-y-3 text-sm text-muted-foreground">
            <p>
              Your {run.presetMin}-minute session is not saved yet because it overlaps:
            </p>
            <ul className="space-y-1 font-medium text-foreground">
              {timer.conflicts.map((conflict) => (
                <li key={conflict.id} className="break-words">
                  {conflict.label}
                </li>
              ))}
            </ul>
            <p>
              If you keep it, both sessions stay in your list and the shared minutes count
              only once.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void timer.keep()}
              className={PRIMARY_BUTTON}
            >
              Keep session
            </button>
            <button
              type="button"
              onClick={() => void timer.discard()}
              className={SECONDARY_BUTTON}
            >
              Discard session
            </button>
          </div>
        </Outcome>
      )}

      {phase === 'saveFailed' && run && (
        <Outcome
          icon={<AlertTriangle className="h-10 w-10 text-danger" />}
          title="Session not saved"
        >
          <ErrorText message={timer.error} />
          <p className="text-sm text-muted-foreground">
            Your finished {run.presetMin}-minute timer is kept until it is saved or
            discarded.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void timer.retry()}
              className={PRIMARY_BUTTON}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => void timer.discard()}
              className={SECONDARY_BUTTON}
            >
              Discard session
            </button>
          </div>
        </Outcome>
      )}

      {phase === 'completed' && run && (
        <Outcome
          icon={<CheckCircle2 className="h-10 w-10 text-accent" />}
          title="Session complete"
        >
          <p className="text-muted-foreground">
            Great work. Your {run.presetMin}-minute study session has been saved.
          </p>
          {linkedNames(run, links).length > 0 && (
            <p className="max-w-full font-medium [overflow-wrap:anywhere]">
              {linkedNames(run, links).join(', ')}
            </p>
          )}
          <ErrorText message={timer.error} />
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void timer.dismiss()}
              className={PRIMARY_BUTTON}
            >
              Start another
            </button>
            <Link href="/sessions" className={SECONDARY_BUTTON}>
              View sessions
            </Link>
          </div>
        </Outcome>
      )}
    </section>
  );
}

type Links = ReturnType<typeof useSubjectsAndTopics>;

/** Preset, subject and topic selection before a run. */
function TimerSetup({
  timer,
  links,
  today,
}: {
  timer: UseTimerResult;
  links: Links;
  today: Today | null;
}) {
  const [defaultPreset, setDefaultPreset] = useState<TimerPreset | null>(null);
  const [chosenPreset, setChosenPreset] = useState<TimerPreset | null>(null);
  /** Undefined until something is chosen here; the address may already name a topic. */
  const [chosenTarget, setChosenTarget] = useState<TopicAddress | null | undefined>();
  const fragment = useFragment();

  useEffect(() => {
    let cancelled = false;
    getPreferences(getDb())
      .then((prefs) => prefs.defaultTimerMin)
      // Without a readable preference the timer is still usable.
      .catch(() => DEFAULT_PREFERENCES.defaultTimerMin)
      .then((preset) => {
        if (!cancelled) setDefaultPreset(preset);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Nothing is preselected until the preference is known, so a quick click on
  // Start cannot run a different duration than the one about to be shown.
  const preset = chosenPreset ?? defaultPreset;
  const target =
    chosenTarget === undefined
      ? existing(parseFragment(fragment ?? ''), links)
      : chosenTarget;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (preset === null) return;
        void timer.start({
          preset,
          subjectId: target?.subjectId ?? null,
          topicId: target?.topicId ?? null,
        });
      }}
      className="mt-6 space-y-5"
    >
      <div
        className={`grid grid-cols-[minmax(0,1fr)] items-center gap-x-12 gap-y-5 p-5 sm:p-8 md:grid-cols-[auto_minmax(0,1fr)] ${CARD}`}
      >
        <TimerFace minutes={preset} />
        <div className="w-full space-y-5">
          <fieldset>
            <legend className={FIELD_LABEL}>Duration in minutes</legend>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {TIMER_PRESETS.map((option) => (
                <label
                  key={option}
                  className={`flex h-11 flex-1 cursor-pointer items-center justify-center rounded-md tabular-nums text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-card has-[:checked]:font-semibold has-[:checked]:text-foreground forced-colors:has-[:checked]:border-2 ${RADIO_FOCUS}`}
                >
                  <input
                    type="radio"
                    name="preset"
                    value={option}
                    checked={option === preset}
                    onChange={() => setChosenPreset(option)}
                    aria-label={`${option} minutes${option === defaultPreset ? ', default' : ''}`}
                    className="sr-only"
                  />
                  <span aria-hidden="true">{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {links.error ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <ErrorText message={links.error} />
              <button
                type="button"
                onClick={() => void links.reload()}
                className={TEXT_LINK}
              >
                Retry
              </button>
            </div>
          ) : (
            <StudyTarget
              subjects={links.subjects}
              topics={links.topics}
              value={target}
              onChange={setChosenTarget}
            />
          )}
          <button
            type="submit"
            disabled={preset === null}
            aria-label={preset === null ? 'Start timer' : `Start ${preset}-minute timer`}
            className={`${PRIMARY_BUTTON} w-full`}
          >
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
            Start
          </button>
          <ErrorText message={timer.error} />
        </div>
      </div>

      <Card
        id="day"
        title="Today"
        actions={
          today && (
            <span className="text-sm text-muted-foreground">
              {formatMinutes(today.minutes)} of {formatMinutes(QUALIFYING_MINUTES)}
            </span>
          )
        }
      >
        {/* Reserves its height, so that the page does not jump. */}
        <div className="min-h-[6.25rem] pt-1">{today && <DayLine today={today} />}</div>
      </Card>
    </form>
  );
}

/** What the countdown is going to start from; on phones without the ring, so that Start is in view. */
function TimerFace({ minutes }: { minutes: TimerPreset | null }) {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex flex-col items-center justify-center border-highlight md:h-52 md:w-52 md:rounded-full md:border-[10px] lg:h-60 lg:w-60"
    >
      <span className="text-5xl font-medium tabular-nums tracking-tight lg:text-[3.5rem]">
        {minutes === null ? '' : `${minutes}:00`}
      </span>
    </div>
  );
}

/** The address without what does not exist, for example a topic deleted meanwhile. */
function existing(
  { subjectId, topicId }: TopicAddress,
  { subjects, topics }: Links,
): TopicAddress | null {
  if (!subjects.some(({ id }) => id === subjectId)) return null;
  const known = topics.some(
    (topic) => topic.id === topicId && topic.subjectId === subjectId,
  );
  return { subjectId, topicId: known ? topicId : null };
}

/** The session and nothing else. */
function Running({
  timer,
  run,
  time,
  name,
}: {
  timer: UseTimerResult;
  run: TimerRun;
  time: string;
  name: string[];
}) {
  const paused = timer.phase === 'paused';
  const donePercent = Math.min(
    100,
    Math.max(0, 100 - (timer.remainingMs / (run.presetMin * 60_000)) * 100),
  );
  const [subject, topic] = name;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] lg:gap-10">
      <div className="max-w-full text-center">
        <p className="text-lg font-semibold [overflow-wrap:anywhere]">
          {topic ?? subject ?? 'Focus'}
        </p>
        <p className="mt-1 text-muted-foreground [overflow-wrap:anywhere]">
          {paused ? 'Paused' : topic ? subject : `${run.presetMin} minutes`}
        </p>
      </div>
      {/* role="timer" is silent by default, unlike aria-live="polite". */}
      <span
        role="timer"
        aria-label="Time remaining"
        className={`text-[clamp(5.25rem,17vw,13.5rem)] font-medium leading-none tracking-[-0.045em] tabular-nums ${
          paused ? 'text-muted-foreground' : ''
        }`}
      >
        {time}
      </span>
      <div
        aria-hidden="true"
        className="h-1 w-full max-w-[24rem] overflow-hidden rounded-full bg-muted forced-color-adjust-none"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${donePercent}%` }}
        />
      </div>
      <ErrorText message={timer.error} />
      <div className="flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => void (paused ? timer.resume() : timer.pause())}
          className={`${PRIMARY_BUTTON} min-w-40`}
          aria-label={paused ? 'Resume timer' : 'Pause timer'}
        >
          {paused ? (
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
          ) : (
            <Pause className="h-5 w-5 fill-current" aria-hidden="true" />
          )}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          onClick={() => void timer.reset()}
          className={buttonClass('quiet')}
          aria-label="Cancel timer"
        >
          Cancel
        </button>
      </div>
      <Link
        href="/"
        className={`${TEXT_LINK} py-3 text-sm !text-muted-foreground hover:!text-accent`}
      >
        {paused ? 'Back to Home' : 'Back to Home, the timer keeps running'}
      </Link>
    </div>
  );
}

/** Subject and topic the run is linked to, as far as there are any. */
function linkedNames(run: TimerRun, links: Links): string[] {
  return [
    links.subjects.find((s) => s.id === run.subjectId)?.name ?? run.subjectNameSnapshot,
    links.topics.find((t) => t.id === run.topicId)?.name ?? run.topicNameSnapshot,
  ].filter((name): name is string => Boolean(name));
}

function ErrorText({ message }: { message: string | null }) {
  if (message === null) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {message}
    </p>
  );
}

function Outcome({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`mx-auto flex max-w-xl flex-col items-center gap-6 px-6 py-12 text-center ${CARD}`}
    >
      <span aria-hidden="true">{icon}</span>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </div>
  );
}
