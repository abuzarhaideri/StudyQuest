'use client';

/**
 * ExamList — displays upcoming and past exams (Requirements 6.1–6.5).
 *
 * Two sections:
 *  - Upcoming: future exams with days-until countdown (date-fns
 *    differenceInCalendarDays), edit and delete per exam.
 *  - Past: visually muted exams whose date has arrived; edit/delete
 *    still available.
 *
 * Uses ConfirmDialog for delete confirmation. Empty states shown for
 * each section independently.
 */

import { differenceInCalendarDays, parseISO } from 'date-fns';
import { CalendarDays, Edit2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { Exam } from '@/lib/db/schema';

interface ExamListProps {
  upcoming: Exam[];
  past: Exam[];
  onEdit: (exam: Exam) => void;
  onDelete: (id: string) => Promise<void>;
}

function daysUntil(examDateLocal: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return differenceInCalendarDays(parseISO(examDateLocal), today);
}

function formatDate(examDateLocal: string): string {
  return parseISO(examDateLocal).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

interface ExamRowProps {
  exam: Exam;
  muted?: boolean;
  onEdit: (exam: Exam) => void;
  onDelete: (id: string) => Promise<void>;
}

function ExamRow({ exam, muted, onEdit, onDelete }: ExamRowProps) {
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const days = daysUntil(exam.examDateLocal);

  async function handleDelete() {
    setDeleting(true);
    try {
      await onDelete(exam.id);
    } finally {
      setDeleting(false);
      setDeleteConfirm(false);
    }
  }

  return (
    <li
      className={[
        'rounded-xl border border-border bg-card p-4',
        muted ? 'opacity-60' : '',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className={['text-sm font-semibold', muted ? 'text-muted-foreground' : 'text-card-foreground'].join(' ')}>
            {exam.title}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDate(exam.examDateLocal)}
            </span>

            {!muted && days >= 0 && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {days === 0 ? 'Today' : days === 1 ? '1 day left' : `${days} days left`}
              </span>
            )}

            {(exam.subjectId || exam.subjectNameSnapshot) && (
              <span>
                {exam.subjectNameSnapshot ?? ''}
              </span>
            )}
          </div>

          {exam.note && (
            <p className="text-xs text-muted-foreground line-clamp-2 mt-1">
              {exam.note}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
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
            className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-400 transition-colors dark:hover:bg-red-950"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {deleteConfirm && (
        <ConfirmDialog
          open={true}
          title={`Delete "${exam.title}"?`}
          message="This exam will be permanently removed from your device."
          confirmLabel={deleting ? 'Deleting…' : 'Delete'}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteConfirm(false)}
          dangerous
        />
      )}
    </li>
  );
}

/**
 * Renders two sections — Upcoming and Past — each with an empty state.
 */
export function ExamList({ upcoming, past, onEdit, onDelete }: ExamListProps) {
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
