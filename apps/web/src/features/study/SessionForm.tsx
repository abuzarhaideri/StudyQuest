'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { BusyButton } from '@/components/ui/BusyButton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { CARD } from '@/components/ui/Card';
import { FIELD, FIELD_ERROR, FIELD_LABEL } from '@/components/ui/fieldStyles';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { formatDay } from '@/lib/calculations/format';
import { runtimeTimezone, todayLocal } from '@/lib/db/dayKey';
import { userMessage } from '@/lib/db/errors';
import type { StudySession, Subject, Topic } from '@/lib/db/schema';
import type { SessionInput, SessionPatch } from '@/lib/db/sessions';
import {
  formatDuration,
  resolveSessionTimes,
  timeInputValue,
  type SessionTimesError,
} from './sessionTimes';
import { DETACHED, SubjectTopicFields } from './SubjectTopicFields';

interface CommonProps {
  subjects: Subject[];
  topics: Topic[];
  onCancel: () => void;
  /** Inside a card: no edge of its own. */
  bare?: boolean;
}

type SessionFormProps = CommonProps &
  (
    | { session?: undefined; onSubmit: (input: SessionInput) => Promise<void> }
    | { session: StudySession; onSubmit: (patch: SessionPatch) => Promise<void> }
  );

interface FormValues {
  date: string;
  startTime: string;
  endTime: string;
  subjectId: string;
  topicId: string;
  note: string;
}

function initialValues(session: StudySession | undefined): FormValues {
  if (!session) {
    return {
      date: todayLocal(),
      startTime: '09:00',
      endTime: '10:00',
      subjectId: '',
      topicId: '',
      note: '',
    };
  }
  const startMs = Date.parse(session.startedAtUtc);
  return {
    date: session.dayLocal,
    startTime: timeInputValue(startMs, session.tz),
    endTime: timeInputValue(startMs + session.durationMin * 60_000, session.tz),
    subjectId: session.subjectId ?? (session.subjectNameSnapshot ? DETACHED : ''),
    topicId: session.topicId ?? (session.topicNameSnapshot ? DETACHED : ''),
    note: session.note ?? '',
  };
}

/** Only what the user changed, so untouched seconds and snapshots survive. */
function toPatch(
  values: FormValues,
  initial: FormValues,
  times: { startMs: number; durationMin: number } | null,
): SessionPatch {
  const patch: SessionPatch = {};
  if (times) {
    patch.startedAtUtc = new Date(times.startMs).toISOString();
    patch.durationMin = times.durationMin;
  }
  if (values.subjectId !== initial.subjectId && values.subjectId !== DETACHED) {
    patch.subjectId = values.subjectId || null;
    patch.subjectNameSnapshot = null;
  }
  const linksChanged =
    values.subjectId !== initial.subjectId || values.topicId !== initial.topicId;
  if (linksChanged && values.topicId !== DETACHED) {
    patch.topicId = values.topicId || null;
    patch.topicNameSnapshot = null;
  }
  if (values.note !== initial.note) patch.note = values.note;
  return patch;
}

/**
 * Creates or edits a session (Requirements 3.1, 3.2, 3.4, 3.8, 4.10). An
 * edited session keeps the timezone it was recorded in.
 */
export function SessionForm({
  session,
  subjects,
  topics,
  onSubmit,
  onCancel,
  bare = false,
}: SessionFormProps) {
  const [initial] = useState(() => initialValues(session));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<SessionTimesError>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const id = useId();
  useReturnFocus(session ? `edit-session-${session.id}` : 'add-session');

  const firstInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    firstInputRef.current?.focus();
  }, []);

  const tz = session?.tz ?? runtimeTimezone();
  const resolved = resolveSessionTimes(values.date, values.startTime, values.endTime, tz);
  const times = 'times' in resolved ? resolved.times : null;

  function change(part: Partial<FormValues>) {
    setValues((current) => ({ ...current, ...part }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError(null);

    const timesChanged =
      values.date !== initial.date ||
      values.startTime !== initial.startTime ||
      values.endTime !== initial.endTime;
    const checkTimes = session === undefined || timesChanged;
    if (checkTimes) {
      if ('errors' in resolved) {
        setErrors(resolved.errors);
        return;
      }
      if (resolved.times.startMs + resolved.times.durationMin * 60_000 > Date.now()) {
        setErrors({ endTime: 'End time cannot be in the future.' });
        return;
      }
    }
    setErrors({});

    setSubmitting(true);
    try {
      if (session) {
        await onSubmit(toPatch(values, initial, timesChanged ? times : null));
      } else if (times) {
        await onSubmit({
          startedAtUtc: new Date(times.startMs).toISOString(),
          durationMin: times.durationMin,
          subjectId: values.subjectId || null,
          topicId: values.topicId || null,
          note: values.note,
          tz,
          source: 'manual',
        });
      }
    } catch (err) {
      setSubmitError(userMessage(err, 'The session could not be saved.'));
    } finally {
      setSubmitting(false);
    }
  }

  const timeError = (field: 'date' | 'startTime' | 'endTime', errorId: string) =>
    errors[field] ? (
      <p id={errorId} role="alert" className={FIELD_ERROR}>
        {errors[field]}
      </p>
    ) : null;

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={session ? 'Edit session' : 'Add session'}
      className={`space-y-4 p-5 ${bare ? '' : CARD}`}
      noValidate
    >
      <h2 className="text-lg font-semibold">
        {session ? 'Edit session' : 'New session'}
      </h2>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <label htmlFor={`${id}-date`} className={FIELD_LABEL}>
            Date
          </label>
          <input
            ref={firstInputRef}
            id={`${id}-date`}
            type="date"
            value={values.date}
            onChange={(e) => change({ date: e.target.value })}
            aria-describedby={errors.date ? `${id}-date-error` : undefined}
            aria-invalid={!!errors.date}
            className={FIELD}
          />
          {timeError('date', `${id}-date-error`)}
        </div>

        <div className="grid grid-cols-1 gap-4 min-[22.5rem]:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={`${id}-start`} className={FIELD_LABEL}>
              Start time
            </label>
            <input
              id={`${id}-start`}
              type="time"
              value={values.startTime}
              onChange={(e) => change({ startTime: e.target.value })}
              aria-describedby={errors.startTime ? `${id}-start-error` : undefined}
              aria-invalid={!!errors.startTime}
              className={FIELD}
            />
            {timeError('startTime', `${id}-start-error`)}
          </div>
          <div className="min-w-0">
            <label htmlFor={`${id}-end`} className={FIELD_LABEL}>
              End time
            </label>
            <input
              id={`${id}-end`}
              type="time"
              value={values.endTime}
              onChange={(e) => change({ endTime: e.target.value })}
              aria-describedby={`${id}-length${errors.endTime ? ` ${id}-end-error` : ''}`}
              aria-invalid={!!errors.endTime}
              className={FIELD}
            />
            {timeError('endTime', `${id}-end-error`)}
          </div>
        </div>
      </div>

      <p id={`${id}-length`} className="text-sm text-muted-foreground">
        {times && `Duration: ${formatDuration(times.durationMin)}.`}
        {times?.endsNextDay && (
          <strong className="font-medium text-foreground">
            {' '}
            Ends the next day, {formatDay(times.endsNextDay)}.
          </strong>
        )}
        {session && tz !== runtimeTimezone() && ` Times are in ${tz}.`}
      </p>

      <SubjectTopicFields
        idPrefix={id}
        subjects={subjects}
        topics={topics}
        subjectId={values.subjectId}
        topicId={values.topicId}
        detached={
          session && {
            subjectName: session.subjectId ? null : session.subjectNameSnapshot,
            topicName: session.topicId ? null : session.topicNameSnapshot,
            topicOf: initial.subjectId,
          }
        }
        onChange={(subjectId, topicId) => change({ subjectId, topicId })}
      />

      <div>
        <label htmlFor={`${id}-notes`} className={FIELD_LABEL}>
          Notes <span className="text-muted-foreground">(optional)</span>
        </label>
        <textarea
          id={`${id}-notes`}
          value={values.note}
          onChange={(e) => change({ note: e.target.value })}
          rows={2}
          className={FIELD}
          placeholder="What did you study?"
        />
      </div>

      {submitError && (
        <p role="alert" className="break-words text-sm text-danger">
          {submitError}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={submitting}>
          {session ? 'Save changes' : 'Add session'}
        </BusyButton>
        <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
