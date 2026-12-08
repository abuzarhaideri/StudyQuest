'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { runtimeTimezone, todayLocal } from '@/lib/db/dayKey';
import { SessionOverlapError } from '@/lib/db/errors';
import type { SessionInput, SessionPatch, StudySession, Subject } from '@/lib/db';
import { checkConflicts } from './hooks/useSessions';

interface SessionFormProps {
  /** If provided, the form is in edit mode and pre-fills from this session. */
  session?: StudySession;
  subjects: Subject[];
  onSubmit: (data: SessionInput | SessionPatch) => Promise<void>;
  onCancel: () => void;
}

function toTimeString(utcIso: string): string {
  // Convert UTC ISO to HH:MM in local time for the input
  const d = new Date(utcIso);
  const h = d.getHours().toString().padStart(2, '0');
  const m = d.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

function toDateString(utcIso: string): string {
  // Convert UTC ISO to YYYY-MM-DD in local time
  const d = new Date(utcIso);
  const y = d.getFullYear();
  const mo = (d.getMonth() + 1).toString().padStart(2, '0');
  const dy = d.getDate().toString().padStart(2, '0');
  return `${y}-${mo}-${dy}`;
}

function localDateTimeToUtcIso(date: string, time: string): string {
  // Combine YYYY-MM-DD and HH:MM into a UTC ISO string using local interpretation
  const local = new Date(`${date}T${time}:00`);
  return local.toISOString();
}

/**
 * Session creation / edit form (Requirements 3.1, 3.2, 3.5, 3.8).
 * Fields: date (YYYY-MM-DD), start time, end time, subject (optional), notes (optional).
 * Validates end > start, valid calendar date, overlap rejection with conflict message.
 * Day Identity Policy: tz and dayLocal stored immutably at insert; never re-derived on edit.
 */
export function SessionForm({ session, subjects, onSubmit, onCancel }: SessionFormProps) {
  const isEdit = session !== undefined;

  const [date, setDate] = useState(() =>
    isEdit ? toDateString(session!.startedAtUtc) : todayLocal(),
  );
  const [startTime, setStartTime] = useState(() =>
    isEdit ? toTimeString(session!.startedAtUtc) : '09:00',
  );
  const [endTime, setEndTime] = useState(() => {
    if (isEdit) {
      const endMs =
        new Date(session!.startedAtUtc).getTime() + session!.durationMin * 60_000;
      return toTimeString(new Date(endMs).toISOString());
    }
    return '10:00';
  });
  const [subjectId, setSubjectId] = useState<string>(
    isEdit ? (session!.subjectId ?? '') : '',
  );
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const firstInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    firstInputRef.current?.focus();
  }, []);

  const validate = useCallback((): boolean => {
    const errors: Record<string, string> = {};
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.date = 'Enter a valid date (YYYY-MM-DD).';
    }
    if (!startTime) {
      errors.startTime = 'Start time is required.';
    }
    if (!endTime) {
      errors.endTime = 'End time is required.';
    }
    if (date && startTime && endTime) {
      const start = new Date(`${date}T${startTime}:00`);
      const end = new Date(`${date}T${endTime}:00`);
      if (isNaN(start.getTime())) {
        errors.date = 'Invalid date or start time.';
      } else if (end <= start) {
        errors.endTime = 'End time must be after start time.';
      } else {
        const durationMin = (end.getTime() - start.getTime()) / 60_000;
        if (durationMin <= 0) {
          errors.endTime = 'Duration must be positive.';
        }
        const nowMs = Date.now();
        if (end.getTime() > nowMs) {
          errors.endTime = 'End time cannot be in the future.';
        }
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }, [date, startTime, endTime]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const startUtc = localDateTimeToUtcIso(date, startTime);
      const endUtc = localDateTimeToUtcIso(date, endTime);
      const durationMin = (new Date(endUtc).getTime() - new Date(startUtc).getTime()) / 60_000;

      // Overlap check
      const conflicts = await checkConflicts(startUtc, durationMin, isEdit ? session!.id : undefined);
      if (conflicts.length > 0) {
        const c = conflicts[0]!;
        const cDate = toDateString(c.startedAtUtc);
        const cStart = toTimeString(c.startedAtUtc);
        const cEndMs = new Date(c.startedAtUtc).getTime() + c.durationMin * 60_000;
        const cEnd = toTimeString(new Date(cEndMs).toISOString());
        setSubmitError(
          `This session overlaps an existing session on ${cDate} from ${cStart} to ${cEnd}.`,
        );
        return;
      }

      if (isEdit) {
        // Day Identity Policy: tz/dayLocal are NOT changed on edit.
        // We only update start time (which may move dayLocal by deliberate edit)
        // and duration. The repo re-derives dayLocal from startedAtUtc + existing tz.
        const patch: SessionPatch = {
          startedAtUtc: startUtc,
          durationMin,
          subjectId: subjectId || null,
        };
        await onSubmit(patch);
      } else {
        const input: SessionInput = {
          startedAtUtc: startUtc,
          durationMin,
          subjectId: subjectId || null,
          tz: runtimeTimezone(),
          source: 'manual',
        };
        await onSubmit(input);
      }
    } catch (err) {
      if (err instanceof SessionOverlapError) {
        setSubmitError(`This session overlaps an existing session.`);
      } else {
        setSubmitError(err instanceof Error ? err.message : 'Failed to save session.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    setFieldErrors({});
    setSubmitError(null);
    onCancel();
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={isEdit ? 'Edit session' : 'Add session'}
      className="space-y-4 rounded-xl border border-border bg-card p-5"
      noValidate
    >
      <h3 className="text-base font-semibold text-card-foreground">
        {isEdit ? 'Edit Session' : 'New Session'}
      </h3>

      {/* Date */}
      <div>
        <label
          htmlFor="session-date"
          className="mb-1 block text-sm font-medium text-foreground"
        >
          Date
        </label>
        <input
          ref={firstInputRef}
          id="session-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-describedby={fieldErrors.date ? 'session-date-error' : undefined}
          aria-invalid={!!fieldErrors.date}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {fieldErrors.date && (
          <p id="session-date-error" role="alert" className="mt-1 text-xs text-red-600">
            {fieldErrors.date}
          </p>
        )}
      </div>

      {/* Start time */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="session-start"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Start time
          </label>
          <input
            id="session-start"
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            aria-describedby={fieldErrors.startTime ? 'session-start-error' : undefined}
            aria-invalid={!!fieldErrors.startTime}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {fieldErrors.startTime && (
            <p id="session-start-error" role="alert" className="mt-1 text-xs text-red-600">
              {fieldErrors.startTime}
            </p>
          )}
        </div>

        {/* End time */}
        <div>
          <label
            htmlFor="session-end"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            End time
          </label>
          <input
            id="session-end"
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            aria-describedby={fieldErrors.endTime ? 'session-end-error' : undefined}
            aria-invalid={!!fieldErrors.endTime}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {fieldErrors.endTime && (
            <p id="session-end-error" role="alert" className="mt-1 text-xs text-red-600">
              {fieldErrors.endTime}
            </p>
          )}
        </div>
      </div>

      {/* Subject (optional) */}
      <div>
        <label
          htmlFor="session-subject"
          className="mb-1 block text-sm font-medium text-foreground"
        >
          Subject <span className="text-muted-foreground">(optional)</span>
        </label>
        <select
          id="session-subject"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">No subject</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Notes (optional) — only shown on new sessions; can extend to edit mode if desired */}
      {!isEdit && (
        <div>
          <label
            htmlFor="session-notes"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Notes <span className="text-muted-foreground">(optional)</span>
          </label>
          <textarea
            id="session-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
            placeholder="What did you study?"
          />
        </div>
      )}

      {/* Submit-level error (overlap, etc.) */}
      {submitError && (
        <p role="alert" className="text-sm text-red-600">
          {submitError}
        </p>
      )}

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Add session'}
        </button>
        <button
          type="button"
          onClick={handleCancel}
          className="flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          Cancel
        </button>
      </div>
    </form>
  );
}
