'use client';

/**
 * ExamForm — create or edit an exam (Requirements 6.1, 6.2, 6.3).
 *
 * Validation rules:
 *  - Title: required, non-empty.
 *  - Date: required; new exams must be a future date (> today).
 *    Existing exams may keep a past date when editing other fields.
 *  - Subject: optional dropdown.
 *  - Notes: optional.
 */

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { todayLocal } from '@/lib/db/dayKey';
import { RepositoryError } from '@/lib/db/errors';
import type { Exam, Subject } from '@/lib/db/schema';
import type { ExamInput, ExamPatch } from '@/lib/db/exams';

interface ExamFormProps {
  /** Existing exam when editing; undefined when creating. */
  exam?: Exam;
  subjects: Subject[];
  onSubmit: (data: ExamInput | ExamPatch) => Promise<void>;
  onCancel: () => void;
}

export function ExamForm({ exam, subjects, onSubmit, onCancel }: ExamFormProps) {
  const isEditing = exam !== undefined;

  const [title, setTitle] = useState(exam?.title ?? '');
  const [date, setDate] = useState(exam?.examDateLocal ?? '');
  const [subjectId, setSubjectId] = useState<string | null>(exam?.subjectId ?? null);
  const [note, setNote] = useState(exam?.note ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset form when the exam prop changes (e.g., opening a different exam for edit)
  useEffect(() => {
    setTitle(exam?.title ?? '');
    setDate(exam?.examDateLocal ?? '');
    setSubjectId(exam?.subjectId ?? null);
    setNote(exam?.note ?? '');
    setErrors({});
  }, [exam]);

  function validate(): Record<string, string> {
    const errs: Record<string, string> = {};
    if (!title.trim()) {
      errs.title = 'Exam name is required.';
    }
    if (!date) {
      errs.date = 'Exam date is required.';
    } else if (!isEditing && date <= todayLocal()) {
      // New exams: date must be strictly in the future (Requirement 6.2).
      errs.date = 'Exam date must be in the future.';
    }
    return errs;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      if (isEditing) {
        const patch: ExamPatch = {
          title: title.trim(),
          examDateLocal: date,
          subjectId: subjectId ?? null,
          note: note.trim() || null,
        };
        await onSubmit(patch);
      } else {
        const input: ExamInput = {
          title: title.trim(),
          examDateLocal: date,
          subjectId: subjectId ?? null,
          note: note.trim() || null,
        };
        await onSubmit(input);
      }
    } catch (err) {
      if (err instanceof RepositoryError) {
        // Map known field errors
        if (err.message.toLowerCase().includes('date')) {
          setErrors({ date: err.message });
        } else if (err.message.toLowerCase().includes('title')) {
          setErrors({ title: err.message });
        } else {
          setErrors({ form: err.message });
        }
      } else {
        setErrors({ form: err instanceof Error ? err.message : 'Failed to save exam.' });
      }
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
        <p role="alert" className="text-sm text-red-600">
          {errors.form}
        </p>
      )}

      {/* Title */}
      <div className="space-y-1">
        <label htmlFor="exam-title" className="block text-sm font-medium text-foreground">
          Exam name <span aria-hidden="true" className="text-red-500">*</span>
        </label>
        <input
          id="exam-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Calculus Final"
          aria-required="true"
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? 'exam-title-error' : undefined}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.title && (
          <p id="exam-title-error" role="alert" className="text-xs text-red-600">
            {errors.title}
          </p>
        )}
      </div>

      {/* Date */}
      <div className="space-y-1">
        <label htmlFor="exam-date" className="block text-sm font-medium text-foreground">
          Exam date <span aria-hidden="true" className="text-red-500">*</span>
        </label>
        <input
          id="exam-date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={!isEditing ? todayLocal() : undefined}
          aria-required="true"
          aria-invalid={!!errors.date}
          aria-describedby={errors.date ? 'exam-date-error' : undefined}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {errors.date && (
          <p id="exam-date-error" role="alert" className="text-xs text-red-600">
            {errors.date}
          </p>
        )}
      </div>

      {/* Subject */}
      <div className="space-y-1">
        <label htmlFor="exam-subject" className="block text-sm font-medium text-foreground">
          Subject <span className="text-muted-foreground font-normal">(optional)</span>
        </label>
        <select
          id="exam-subject"
          value={subjectId ?? ''}
          onChange={(e) => setSubjectId(e.target.value || null)}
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
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
        />
      </div>

      {/* Actions */}
      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-primary transition-opacity"
        >
          {submitting ? 'Saving…' : isEditing ? 'Save changes' : 'Add exam'}
        </button>
      </div>
    </form>
  );
}
