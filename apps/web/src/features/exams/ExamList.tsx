'use client';

import { useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { CalendarDays, Edit2, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatDay } from '@/lib/calculations/format';
import { userMessage } from '@/lib/db/errors';
import type { Exam, Subject } from '@/lib/db/schema';

interface ExamListProps {
  /** Current local day, 'YYYY-MM-DD'. */
  today: string;
  subjects: Subject[];
  upcoming: Exam[];
  past: Exam[];
  onEdit: (exam: Exam) => void;
  onDelete: (exam: Exam) => Promise<void>;
}

/** Countdown label, or null once the exam day is over (6.5). */
function daysLeftLabel(examDateLocal: string, today: string): string | null {
  const days = differenceInCalendarDays(parseISO(examDateLocal), parseISO(today));
  if (days < 0) return null;
  if (days === 0) return 'Today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

/** The live subject's name, or the recorded name of a deleted one. */
function subjectLabel(exam: Exam, subjects: Subject[]): string | null {
  const live = subjects.find((s) => s.id === exam.subjectId);
  if (live) return live.name;
  return exam.subjectNameSnapshot && `${exam.subjectNameSnapshot} (deleted)`;
}

interface ExamRowProps {
  exam: Exam;
  today: string;
  subjects: Subject[];
  muted?: boolean;
  onEdit: (exam: Exam) => void;
  onDelete: (exam: Exam) => Promise<void>;
}

function ExamRow({ exam, today, subjects, muted, onEdit, onDelete }: ExamRowProps) {
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const daysLeft = daysLeftLabel(exam.examDateLocal, today);
  const subject = subjectLabel(exam, subjects);

  async function handleDelete() {
    setDeleteError(null);
    try {
      await onDelete(exam);
    } catch (err) {
      setDeleteError(userMessage(err, 'The exam could not be deleted.'));
    }
    setDeleteConfirm(false);
  }

  return (
    <li
      className={`rounded-xl border border-border p-4 ${muted ? 'border-dashed' : 'bg-card'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p
            className={`break-words text-sm font-semibold ${muted ? 'text-muted-foreground' : 'text-card-foreground'}`}
          >
            {exam.title}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDay(exam.examDateLocal)}
            </span>

            {daysLeft && (
              <span className="rounded-full border border-primary px-2 py-0.5 text-xs font-medium text-primary">
                {daysLeft}
              </span>
            )}

            {subject && <span className="min-w-0 max-w-full break-words">{subject}</span>}
          </div>

          {exam.note && (
            <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">
              {exam.note}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            id={`edit-exam-${exam.id}`}
            onClick={() => onEdit(exam)}
            aria-label={`Edit exam ${exam.title}`}
            className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            aria-label={`Delete exam ${exam.title}`}
            className="rounded p-1.5 text-muted-foreground hover:bg-danger-surface hover:text-danger focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {deleteError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {deleteError}
        </p>
      )}

      {deleteConfirm && (
        <ConfirmDialog
          open={true}
          title={`Delete "${exam.title}"?`}
          message="This exam will be permanently removed from your device."
          confirmLabel="Delete"
          onConfirm={handleDelete}
          onCancel={() => setDeleteConfirm(false)}
          dangerous
        />
      )}
    </li>
  );
}

/**
 * Upcoming exams with a countdown, then exams whose day has arrived, which
 * stay listed and editable (Requirements 6.3-6.5).
 */
export function ExamList({
  today,
  subjects,
  upcoming,
  past,
  onEdit,
  onDelete,
}: ExamListProps) {
  return (
    <div className="space-y-8">
      {/* Upcoming section */}
      <section aria-labelledby="upcoming-exams-heading">
        <h2
          id="upcoming-exams-heading"
          className="mb-3 text-base font-semibold text-foreground"
        >
          Upcoming
        </h2>
        {upcoming.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            No upcoming exams. Add one to start planning.
          </p>
        ) : (
          <ul className="space-y-3" aria-label="Upcoming exams">
            {upcoming.map((exam) => (
              <ExamRow
                key={exam.id}
                exam={exam}
                today={today}
                subjects={subjects}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </ul>
        )}
      </section>

      {/* Past section */}
      {past.length > 0 && (
        <section aria-labelledby="past-exams-heading">
          <h2
            id="past-exams-heading"
            className="mb-3 text-base font-semibold text-foreground"
          >
            Past
          </h2>
          <ul className="space-y-3" aria-label="Past exams">
            {past.map((exam) => (
              <ExamRow
                key={exam.id}
                exam={exam}
                today={today}
                subjects={subjects}
                muted
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
