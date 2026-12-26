'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BusyButton } from '@/components/ui/BusyButton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import { addDays } from '@studyquest/shared';
import { isValidDayKey, todayLocal } from '@/lib/db/dayKey';
import { userMessage } from '@/lib/db/errors';
import type { ExamInput } from '@/lib/db/exams';
import type { Exam, Subject } from '@/lib/db/schema';

/** Form result; both snapshot and subject are left out when unchanged. */
export type ExamFormData = Omit<ExamInput, 'subjectId'> & {
  subjectId?: string | null;
  subjectNameSnapshot?: null;
};

interface ExamFormProps {
  /** Existing exam when editing; undefined when creating. */
  exam?: Exam;
  subjects: Subject[];
  onSubmit: (data: ExamFormData) => Promise<void>;
  onCancel: () => void;
}

/** Select value meaning "leave the deleted subject as recorded". */
const DETACHED = 'detached';

/**
 * Creates or edits an exam (Requirements 6.1-6.3). The date must be in the
 * future, except that an exam which already took place keeps its own date.
 */
export function ExamForm({ exam, subjects, onSubmit, onCancel }: ExamFormProps) {
  const isEditing = exam !== undefined;
  const initialSubject = exam?.subjectId ?? (exam?.subjectNameSnapshot ? DETACHED : '');

  const [title, setTitle] = useState(exam?.title ?? '');
  const [date, setDate] = useState(exam?.examDateLocal ?? '');
  const [subjectId, setSubjectId] = useState(initialSubject);
  const [note, setNote] = useState(exam?.note ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const openerId = exam ? `edit-exam-${exam.id}` : 'add-exam';
  useReturnFocus(openerId);
  // The form is above the list, so the row that gets focus back can be far below.
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        const opener = document.getElementById(openerId);
        if (opener === document.activeElement) {
          opener?.scrollIntoView({ block: 'nearest' });
        }
      });
    },
    [openerId],
  );

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (!title.trim()) {
      errs.title = 'Exam name is required.';
    }
    if (!isValidDayKey(date)) {
      errs.date = 'Enter a valid exam date.';
    } else if (date !== exam?.examDateLocal && date <= todayLocal()) {
      errs.date = 'Exam date must be in the future.';
    }
    return errs;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      await onSubmit({
        title,
        examDateLocal: date,
        note,
        ...(subjectId === initialSubject || subjectId === DETACHED
          ? {}
          : { subjectId: subjectId || null, subjectNameSnapshot: null }),
      });
    } catch (err) {
      setErrors({ form: userMessage(err, 'The exam could not be saved.') });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={isEditing ? 'Edit exam' : 'Add exam'}
      className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4"
      noValidate
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">
          {isEditing ? 'Edit Exam' : 'New Exam'}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel"
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {errors.form && (
        <p role="alert" className="text-sm text-danger">
          {errors.form}
        </p>
      )}

      {/* Title */}
      <div className="space-y-1">
        <label htmlFor="exam-title" className="block text-sm font-medium text-foreground">
          Exam name{' '}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <input
          id="exam-title"
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Calculus Final"
          aria-required="true"
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? 'exam-title-error' : undefined}
          className="w-full rounded-lg border border-input-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.title && (
          <p id="exam-title-error" role="alert" className="text-xs text-danger">
            {errors.title}
          </p>
        )}
      </div>

      {/* Date */}
      <div className="space-y-1">
        <label htmlFor="exam-date" className="block text-sm font-medium text-foreground">
          Exam date{' '}
          <span aria-hidden="true" className="text-danger">
            *
          </span>
        </label>
        <input
          id="exam-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={isEditing ? undefined : addDays(todayLocal(), 1)}
          aria-required="true"
          aria-invalid={!!errors.date}
          aria-describedby={errors.date ? 'exam-date-error' : undefined}
          className="w-full rounded-lg border border-input-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.date && (
          <p id="exam-date-error" role="alert" className="text-xs text-danger">
            {errors.date}
          </p>
        )}
      </div>

      {/* Subject */}
      <div className="space-y-1">
        <label
          htmlFor="exam-subject"
          className="block text-sm font-medium text-foreground"
        >
          Subject <span className="text-muted-foreground font-normal">(optional)</span>
        </label>
        <select
          id="exam-subject"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          className="w-full rounded-lg border border-input-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">No subject</option>
          {initialSubject === DETACHED && (
            <option value={DETACHED}>{exam?.subjectNameSnapshot} (deleted)</option>
          )}
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Notes */}
      <div className="space-y-1">
        <label htmlFor="exam-notes" className="block text-sm font-medium text-foreground">
          Notes <span className="text-muted-foreground font-normal">(optional)</span>
        </label>
        <textarea
          id="exam-notes"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Topics to revise, location, etc."
          className="w-full rounded-lg border border-input-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {/* Actions */}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
          Cancel
        </button>
        <BusyButton type="submit" busy={submitting}>
          {isEditing ? 'Save changes' : 'Add exam'}
        </BusyButton>
      </div>
    </form>
  );
}
