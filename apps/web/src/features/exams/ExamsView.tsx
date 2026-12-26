'use client';

import { AlertCircle, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import { Notice } from '@/components/ui/Notice';
import { buttonClass } from '@/components/ui/buttonStyles';
import type { Exam } from '@/lib/db/schema';
import { ExamForm, type ExamFormData } from './ExamForm';
import { ExamList } from './ExamList';
import { useExams } from './hooks/useExams';

/** Exams page: add/edit form above the upcoming and past lists. */
export function ExamsView() {
  const exams = useExams();
  const { loading, error, reload } = exams;

  const [showForm, setShowForm] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | undefined>(undefined);

  const [notice, setNotice] = useState<string | null>(null);

  function openAddForm() {
    setEditingExam(undefined);
    setShowForm(true);
  }

  function openEditForm(exam: Exam) {
    setEditingExam(exam);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingExam(undefined);
  }

  async function handleSubmit(data: ExamFormData) {
    setNotice(null);
    if (editingExam) await exams.update(editingExam.id, data);
    else await exams.add(data);
    closeForm();
    setNotice(`${editingExam ? 'Saved' : 'Added'} exam "${data.title.trim()}".`);
  }

  async function handleDelete(exam: Exam) {
    setNotice(null);
    await exams.remove(exam.id);
    setNotice(`Deleted exam "${exam.title}".`);
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Exams</h1>
        <button
          type="button"
          id="add-exam"
          onClick={openAddForm}
          className={buttonClass('primary')}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add exam
        </button>
      </div>

      {/* Add / Edit form */}
      {showForm && (
        <ExamForm
          key={editingExam?.id ?? 'new'}
          exam={editingExam}
          subjects={exams.subjects}
          onSubmit={handleSubmit}
          onCancel={closeForm}
        />
      )}

      <div className="break-words">
        <Notice message={notice} />
      </div>

      {/* Loading state */}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading exams…
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
          <button
            type="button"
            onClick={() => void reload()}
            className="ml-auto rounded text-xs underline focus:outline-none focus:ring-2 focus:ring-danger"
          >
            Retry
          </button>
        </div>
      )}

      {/* Exam list */}
      {!loading && !error && (
        <ExamList
          today={exams.today}
          subjects={exams.subjects}
          upcoming={exams.upcoming}
          past={exams.past}
          onEdit={openEditForm}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
