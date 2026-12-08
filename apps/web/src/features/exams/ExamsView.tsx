'use client';

/**
 * ExamsView — full exams page UI (Requirements 6.1–6.6).
 *
 * Composes useExams, ExamForm and ExamList:
 *  - Shows an "Add exam" button to open the create form.
 *  - Clicking edit on a row opens the form pre-filled.
 *  - Deletes go through ExamList's ConfirmDialog.
 *
 * Also loads subjects from IndexedDB so ExamForm can offer a dropdown.
 */

import { AlertCircle, Loader2, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getDb } from '@/lib/db/db';
import { listSubjects } from '@/lib/db/subjects';
import type { Exam, Subject } from '@/lib/db/schema';
import type { ExamInput, ExamPatch } from '@/lib/db/exams';
import { ExamForm } from './ExamForm';
import { ExamList } from './ExamList';
import { useExams } from './hooks/useExams';

export function ExamsView() {
  const { upcoming, past, loading, error, add, update, remove, reload } = useExams();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingExam, setEditingExam] = useState<Exam | undefined>(undefined);

  // Load subjects for the dropdown in ExamForm.
  useEffect(() => {
    const db = getDb();
    listSubjects(db)
      .then(setSubjects)
      .catch(() => setSubjects([]));
  }, []);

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

  async function handleSubmit(data: ExamInput | ExamPatch) {
    if (editingExam) {
      await update(editingExam.id, data as ExamPatch);
    } else {
      await add(data as ExamInput);
    }
    closeForm();
    await reload();
  }

  async function handleDelete(id: string) {
    await remove(id);
    await reload();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Exams</h1>
        <button
          type="button"
          onClick={openAddForm}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-opacity"
          aria-label="Add exam"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add exam
        </button>
      </div>

      {/* Add / Edit form */}
      {showForm && (
        <ExamForm
          exam={editingExam}
          subjects={subjects}
          onSubmit={handleSubmit}
          onCancel={closeForm}
        />
      )}

      {/* Loading state */}
      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading exams…
        </div>
      )}

      {/* Error state */}
      {!loading && error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
          <button
            type="button"
            onClick={() => void reload()}
            className="ml-auto text-xs underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Exam list */}
      {!loading && !error && (
        <ExamList
          upcoming={upcoming}
          past={past}
          onEdit={openEditForm}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}
