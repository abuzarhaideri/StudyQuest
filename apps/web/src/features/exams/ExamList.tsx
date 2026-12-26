'use client';

import { useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Pencil, Trash2 } from 'lucide-react';
import { ICON_BUTTON, ICON_BUTTON_DANGER } from '@/components/ui/buttonStyles';
import { Card } from '@/components/ui/Card';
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
    <li className="py-3 pl-5 pr-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 gap-4 py-2 sm:flex sm:items-start">
          <div className="min-w-0 flex-1">
            <p
              className={`break-words font-medium ${muted ? 'text-muted-foreground' : ''}`}
            >
              {exam.title}
            </p>
            <p className="mt-0.5 break-words text-sm text-muted-foreground">
              {formatDay(exam.examDateLocal)}
              {subject && `, ${subject}`}
            </p>
            {exam.note && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                {exam.note}
              </p>
            )}
          </div>
          {daysLeft && (
            <span className="inline-block shrink-0 rounded-md bg-highlight px-2 py-0.5 text-sm font-semibold text-accent max-sm:mt-2">
              {daysLeft}
            </span>
          )}
        </div>
        <div className="flex shrink-0">
          <button
            type="button"
            id={`edit-exam-${exam.id}`}
            onClick={() => onEdit(exam)}
            aria-label={`Edit exam ${exam.title}`}
            className={ICON_BUTTON}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            aria-label={`Delete exam ${exam.title}`}
            className={ICON_BUTTON_DANGER}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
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
    <div className="space-y-5">
      <Card id="upcoming-exams" title="Upcoming" flush>
        {upcoming.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            No upcoming exams. Add one to start planning.
          </p>
        ) : (
          <ul className="divide-y divide-border" aria-label="Upcoming exams">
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
      </Card>

      {past.length > 0 && (
        <Card id="past-exams" title="Past" flush>
          <ul className="divide-y divide-border" aria-label="Past exams">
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
        </Card>
      )}
    </div>
  );
}
