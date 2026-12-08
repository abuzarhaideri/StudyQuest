'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useSessions } from './hooks/useSessions';
import { SessionForm } from './SessionForm';
import { SessionList } from './SessionList';
import type { SessionInput, SessionPatch } from '@/lib/db';

/**
 * Sessions page view — manages add-form visibility and delegates to
 * the hook for all data operations.
 */
export function SessionsView() {
  const { sessions, subjects, loading, error, add, update, remove } = useSessions();
  const [showForm, setShowForm] = useState(false);

  async function handleAdd(data: SessionInput | SessionPatch) {
    await add(data as SessionInput);
    setShowForm(false);
  }

  async function handleUpdate(id: string, patch: SessionPatch) {
    await update(id, patch);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Study Sessions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Record and manage your manual study sessions.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add session
          </button>
        )}
      </div>

      {showForm && (
        <SessionForm
          subjects={subjects}
          onSubmit={handleAdd}
          onCancel={() => setShowForm(false)}
        />
      )}

      <SessionList
        sessions={sessions}
        subjects={subjects}
        loading={loading}
        error={error}
        onUpdate={handleUpdate}
        onDelete={remove}
      />
    </div>
  );
}
