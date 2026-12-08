'use client';

import { useState } from 'react';
import { AlertCircle, Edit2, Loader2, Trash2 } from 'lucide-react';
import type { SessionPatch, StudySession, Subject } from '@/lib/db';
import { SessionForm } from './SessionForm';

interface SessionListProps {
  sessions: StudySession[];
  subjects: Subject[];
  loading: boolean;
  error: string | null;
  onUpdate: (id: string, patch: SessionPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function subjectName(session: StudySession, subjects: Subject[]): string {
  if (session.subjectId) {
    const sub = subjects.find((s) => s.id === session.subjectId);
    if (sub) return sub.name;
  }
  if (session.subjectNameSnapshot) {
    return `${session.subjectNameSnapshot} (deleted)`;
  }
  return '—';
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatTime(utcIso: string): string {
  const d = new Date(utcIso);
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function formatDate(dayLocal: string): string {
  // dayLocal is YYYY-MM-DD
  const d = new Date(`${dayLocal}T00:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Session list with inline editing and inline delete confirmation.
 * Requirements 3.4, 3.5, 4.10.
 */
export function SessionList({
  sessions,
  subjects,
  loading,
  error,
  onUpdate,
  onDelete,
}: SessionListProps) {
  const [dateFilter, setDateFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
        Loading sessions…
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {error}
      </div>
    );
  }

  // Apply filters
  const filtered = sessions.filter((s) => {
    if (dateFilter && s.dayLocal !== dateFilter) return false;
    if (subjectFilter && s.subjectId !== subjectFilter) return false;
    return true;
  });

  async function confirmDelete(id: string) {
    setDeleteError(null);
    try {
      await onDelete(id);
      setDeletingId(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete session.');
    }
  }

  async function handleUpdate(id: string, data: Parameters<typeof onUpdate>[1]) {
    await onUpdate(id, data as SessionPatch);
    setEditingId(null);
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div>
          <label
            htmlFor="filter-date"
            className="mb-1 block text-xs font-medium text-muted-foreground"
          >
            Filter by date
          </label>
          <input
            id="filter-date"
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label
            htmlFor="filter-subject"
            className="mb-1 block text-xs font-medium text-muted-foreground"
          >
            Filter by subject
          </label>
          <select
            id="filter-subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        {(dateFilter || subjectFilter) && (
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setSubjectFilter('');
            }}
            className="self-end text-xs text-muted-foreground underline hover:text-foreground"
          >
            Clear filters
          </button>
        )}
      </div>

      {deleteError && (
        <p role="alert" className="text-sm text-red-600">
          {deleteError}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {sessions.length === 0
            ? 'No sessions yet. Add your first study session above.'
            : 'No sessions match the current filters.'}
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Session list">
          {filtered.map((session) => {
            const endMs =
              new Date(session.startedAtUtc).getTime() + session.durationMin * 60_000;
            const endTime = formatTime(new Date(endMs).toISOString());

            if (editingId === session.id) {
              return (
                <li key={session.id}>
                  <SessionForm
                    session={session}
                    subjects={subjects}
                    onSubmit={(data) => handleUpdate(session.id, data as SessionPatch)}
                    onCancel={() => setEditingId(null)}
                  />
                </li>
              );
            }

            const isDeleting = deletingId === session.id;

            return (
              <li
                key={session.id}
                className="rounded-xl border border-border bg-card p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-card-foreground">
                      {formatDate(session.dayLocal)}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {formatTime(session.startedAtUtc)} – {endTime}{' '}
                      <span className="font-medium text-foreground">
                        ({formatDuration(session.durationMin)})
                      </span>
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {subjectName(session, subjects)}
                      {session.source === 'timer' && (
                        <span className="ml-2 rounded bg-accent/10 px-1.5 py-0.5 text-xs text-accent-foreground">
                          timer
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(session.id)}
                      aria-label={`Edit session on ${session.dayLocal}`}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeletingId(session.id);
                        setDeleteError(null);
                      }}
                      aria-label={`Delete session on ${session.dayLocal}`}
                      className="rounded p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-red-400 transition-colors dark:hover:bg-red-950"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Inline delete confirmation */}
                {isDeleting && (
                  <div className="mt-3 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm dark:border-red-800 dark:bg-red-950">
                    <span className="flex-1 text-red-700 dark:text-red-300">
                      Delete this session?
                    </span>
                    <button
                      type="button"
                      onClick={() => confirmDelete(session.id)}
                      className="rounded bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(null)}
                      className="rounded border border-red-200 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-400 dark:border-red-700 dark:text-red-300"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
