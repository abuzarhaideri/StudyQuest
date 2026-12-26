'use client';

import { useEffect, useState } from 'react';
import { BusyButton } from '@/components/ui/BusyButton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { CARD } from '@/components/ui/Card';
import { FIELD, FIELD_ERROR, FIELD_LABEL } from '@/components/ui/fieldStyles';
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
      className={`space-y-4 p-5 ${CARD}`}
      noValidate
    >
      <h2 className="text-lg font-semibold">{isEditing ? 'Edit exam' : 'New exam'}</h2>

      {errors.form && (
        <p role="alert" className="text-sm text-danger">
          {errors.form}
        </p>
      )}

      <div className="min-w-0">
        <label htmlFor="exam-title" className={FIELD_LABEL}>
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
          className={FIELD}
        />
        {errors.title && (
          <p id="exam-title-error" role="alert" className={FIELD_ERROR}>
            {errors.title}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="exam-date" className={FIELD_LABEL}>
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
            className={FIELD}
          />
          {errors.date && (
            <p id="exam-date-error" role="alert" className={FIELD_ERROR}>
              {errors.date}
            </p>
          )}
        </div>

        <div className="min-w-0">
          <label htmlFor="exam-subject" className={FIELD_LABEL}>
            Subject <span className="text-muted-foreground font-normal">(optional)</span>
          </label>
          <select
            id="exam-subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className={FIELD}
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
      </div>

      <div className="min-w-0">
        <label htmlFor="exam-notes" className={FIELD_LABEL}>
          Notes <span className="text-muted-foreground font-normal">(optional)</span>
        </label>
        <textarea
          id="exam-notes"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="Topics to revise, location, etc."
          className={FIELD}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <BusyButton type="submit" busy={submitting}>
          {isEditing ? 'Save changes' : 'Add exam'}
        </BusyButton>
        <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
          Cancel
        </button>
      </div>
    </form>
  );
}
