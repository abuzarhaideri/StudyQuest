'use client';

/**
 * Focus timer page: preset selection, countdown, and what happens to the
 * session once the countdown ends (Requirements 5.1-5.8, 3.9, 11.3).
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Loader2, Timer } from 'lucide-react';
import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import { getDb } from '@/lib/db/db';
import { getPreferences } from '@/lib/db/preferences';
import { DEFAULT_PREFERENCES } from '@/lib/db/schema';
import type { TimerRun } from '@/lib/db/timerState';
import { useSubjectsAndTopics } from '../study/hooks/useSubjectsAndTopics';
import { SubjectTopicFields } from '../study/SubjectTopicFields';
import { useTimer, type TimerPhase, type UseTimerResult } from './hooks/useTimer';

const PRIMARY_BUTTON =
  'rounded-xl bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background transition-opacity';
const SECONDARY_BUTTON =
  'rounded-xl border border-border px-6 py-3 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors';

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

export function TimerView() {
  const timer = useTimer();
  const { phase, run, remainingMs } = timer;
  const links = useSubjectsAndTopics();

  const active = phase === 'running' || phase === 'paused';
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
      className="mx-auto max-w-xl focus:outline-none"
    >
      <h1 className="text-center text-2xl font-bold text-foreground">Focus Timer</h1>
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

      {phase === 'idle' && <TimerSetup timer={timer} links={links} />}

      {active && run && (
        <div className="flex flex-col items-center gap-6 py-8">
          <CountdownRing
            time={time}
            fraction={remainingMs / (run.presetMin * 60_000)}
            paused={phase === 'paused'}
            presetMin={run.presetMin}
          />
          <LinkedTo run={run} links={links} />
          <ErrorText message={timer.error} />
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void (phase === 'paused' ? timer.resume() : timer.pause())}
              className={PRIMARY_BUTTON}
              aria-label={phase === 'paused' ? 'Resume timer' : 'Pause timer'}
            >
              {phase === 'paused' ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => void timer.reset()}
              className={SECONDARY_BUTTON}
              aria-label="Reset timer"
            >
              Reset
            </button>
          </div>
        </div>
      )}

      {phase === 'saving' && (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Saving your session…
        </p>
      )}

      {phase === 'overlap' && run && (
        <Outcome
          icon={<AlertTriangle className="h-10 w-10 text-primary" />}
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
          icon={<CheckCircle2 className="h-10 w-10 text-primary" />}
          title="Session Complete!"
        >
          <p className="text-muted-foreground">
            Great work. Your {run.presetMin}-minute study session has been saved.
          </p>
          <LinkedTo run={run} links={links} />
          <ErrorText message={timer.error} />
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void timer.dismiss()}
              className={PRIMARY_BUTTON}
            >
              Start New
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
function TimerSetup({ timer, links }: { timer: UseTimerResult; links: Links }) {
  const [defaultPreset, setDefaultPreset] = useState<TimerPreset | null>(null);
  const [chosenPreset, setChosenPreset] = useState<TimerPreset | null>(null);
  const [subjectId, setSubjectId] = useState('');
  const [topicId, setTopicId] = useState('');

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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (preset === null) return;
        void timer.start({
          preset,
          subjectId: subjectId || null,
          topicId: topicId || null,
        });
      }}
      className="space-y-6 py-6"
    >
      <div className="text-center">
        <Timer className="mx-auto mb-2 h-12 w-12 text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          Choose a duration to start a focused study session.
        </p>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-foreground">Duration</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {TIMER_PRESETS.map((option) => {
            const checked = option === preset;
            return (
              <label
                key={option}
                className={[
                  'cursor-pointer rounded-xl border-2 bg-card px-4 py-5 text-center shadow-sm transition-colors',
                  'hover:border-primary focus-within:ring-2 focus-within:ring-primary',
                  checked ? 'border-primary' : 'border-border',
                ].join(' ')}
              >
                <input
                  type="radio"
                  name="preset"
                  value={option}
                  checked={checked}
                  onChange={() => setChosenPreset(option)}
                  aria-label={`${option} minutes${option === defaultPreset ? ', default' : ''}`}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`block text-2xl font-bold ${checked ? 'text-primary' : 'text-foreground'}`}
                >
                  {option}
                </span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 block text-xs text-muted-foreground"
                >
                  {option === defaultPreset ? 'min · default' : 'min'}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {links.error ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <ErrorText message={links.error} />
          <button
            type="button"
            onClick={() => void links.reload()}
            className="rounded underline focus:outline-none focus:ring-2 focus:ring-primary"
          >
            Retry
          </button>
        </div>
      ) : (
        <SubjectTopicFields
          idPrefix="timer"
          subjects={links.subjects}
          topics={links.topics}
          subjectId={subjectId}
          topicId={topicId}
          onChange={(nextSubject, nextTopic) => {
            setSubjectId(nextSubject);
            setTopicId(nextTopic);
          }}
        />
      )}

      <ErrorText message={timer.error} />

      <button
        type="submit"
        disabled={preset === null}
        aria-label={preset === null ? 'Start timer' : `Start ${preset}-minute timer`}
        className={`${PRIMARY_BUTTON} w-full disabled:opacity-60`}
      >
        Start
      </button>
    </form>
  );
}

const RADIUS = 88;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function CountdownRing({
  time,
  fraction,
  paused,
  presetMin,
}: {
  time: string;
  fraction: number;
  paused: boolean;
  presetMin: number;
}) {
  return (
    <div className="relative flex items-center justify-center">
      <svg width="200" height="200" aria-hidden="true">
        <circle
          cx="100"
          cy="100"
          r={RADIUS}
          fill="none"
          stroke="var(--color-muted)"
          strokeWidth="8"
        />
        <circle
          cx="100"
          cy="100"
          r={RADIUS}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={(1 - Math.min(1, fraction)) * CIRCUMFERENCE}
          transform="rotate(-90 100 100)"
          className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        {/* role="timer" is silent by default, unlike aria-live="polite". */}
        <span
          role="timer"
          aria-label="Time remaining"
          className="font-mono text-5xl font-bold tabular-nums text-foreground"
        >
          {time}
        </span>
        <span className="mt-1 text-sm text-muted-foreground">
          {paused ? 'Paused' : `${presetMin} min`}
        </span>
      </div>
    </div>
  );
}

/** Subject and topic the run is linked to, if any. */
function LinkedTo({ run, links }: { run: TimerRun; links: Links }) {
  const names = [
    links.subjects.find((s) => s.id === run.subjectId)?.name ?? run.subjectNameSnapshot,
    links.topics.find((t) => t.id === run.topicId)?.name ?? run.topicNameSnapshot,
  ].filter(Boolean);
  if (names.length === 0) return null;
  return (
    <p className="max-w-full break-words text-center text-sm font-medium text-foreground">
      {names.join(' · ')}
    </p>
  );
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
    <div className="flex flex-col items-center gap-6 py-10 text-center">
      <span aria-hidden="true">{icon}</span>
      <h2 className="text-xl font-bold text-foreground">{title}</h2>
      {children}
    </div>
  );
}
