'use client';

import { useState } from 'react';
import { AlertCircle, Loader2, Plus } from 'lucide-react';
import { Notice } from '@/components/ui/Notice';
import { buttonClass } from '@/components/ui/buttonStyles';
import { runtimeTimezone } from '@/lib/db/dayKey';
import type { StudySession } from '@/lib/db/schema';
import type { SessionInput, SessionPatch } from '@/lib/db/sessions';
import { useSessions } from './hooks/useSessions';
import { useSubjectsAndTopics } from './hooks/useSubjectsAndTopics';
import { SessionForm } from './SessionForm';
import { SessionList } from './SessionList';
import { sessionLabel } from './sessionTimes';

const FILTER_LABEL = 'mb-1 block text-xs font-medium text-muted-foreground';
const FILTER_INPUT =
  'w-full min-w-0 rounded-lg border border-input-border bg-background px-3 py-1.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

/** Sessions page: add form, date-range and subject filters, and the list. */
export function SessionsView() {
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = fromDay !== '' || toDay !== '' || subjectId !== '';
  const invalidRange = fromDay !== '' && toDay !== '' && fromDay > toDay;

  const links = useSubjectsAndTopics();
  const list = useSessions({
    fromDay: invalidRange ? undefined : fromDay || undefined,
    toDay: invalidRange ? undefined : toDay || undefined,
    subjectId: subjectId || undefined,
  });

  const error = list.error ?? links.error;

  async function handleAdd(input: SessionInput) {
    setNotice(null);
    await list.add(input);
    setShowForm(false);
    const tz = input.tz ?? runtimeTimezone();
    setNotice(`Added session on ${sessionLabel({ ...input, tz })}.`);
  }

  async function handleUpdate(session: StudySession, patch: SessionPatch) {
    setNotice(null);
    await list.update(session.id, patch);
    setNotice(`Saved session on ${sessionLabel({ ...session, ...patch })}.`);
  }

  async function handleDelete(session: StudySession) {
    setNotice(null);
    await list.remove(session.id);
    setNotice(`Deleted session on ${sessionLabel(session)}.`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Study Sessions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add sessions by hand and manage everything you have recorded.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            id="add-session"
            onClick={() => setShowForm(true)}
            className={buttonClass('primary')}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add session
          </button>
        )}
      </div>

      {showForm && (
        <SessionForm
          subjects={links.subjects}
          topics={links.topics}
          onSubmit={handleAdd}
          onCancel={() => setShowForm(false)}
        />
      )}

      <fieldset className="space-y-2">
        <legend className="sr-only">Filter sessions</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <label htmlFor="filter-from" className={FILTER_LABEL}>
              From
            </label>
            <input
              id="filter-from"
              type="date"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => setFromDay(e.target.value)}
              aria-invalid={invalidRange}
              aria-describedby={invalidRange ? 'filter-range-error' : undefined}
              className={FILTER_INPUT}
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="filter-to" className={FILTER_LABEL}>
              To
            </label>
            <input
              id="filter-to"
              type="date"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => setToDay(e.target.value)}
              aria-invalid={invalidRange}
              aria-describedby={invalidRange ? 'filter-range-error' : undefined}
              className={FILTER_INPUT}
            />
          </div>
          <div className="col-span-2 min-w-0 sm:col-span-1">
            <label htmlFor="filter-subject" className={FILTER_LABEL}>
              Filter by subject
            </label>
            <select
              id="filter-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={FILTER_INPUT}
            >
              <option value="">All subjects</option>
              {links.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {filtered && (
            <button
              type="button"
              onClick={() => {
                setFromDay('');
                setToDay('');
                setSubjectId('');
              }}
              className="self-end justify-self-start rounded py-2 text-xs text-muted-foreground underline hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            >
              Clear filters
            </button>
          )}
        </div>
        {invalidRange && (
          <p id="filter-range-error" role="alert" className="text-xs text-danger">
            The From date must not be after the To date. Showing all dates.
          </p>
        )}
      </fieldset>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
          <button
            type="button"
            onClick={() => {
              void list.reload();
              void links.reload();
            }}
            className="ml-auto rounded text-xs underline focus:outline-none focus:ring-2 focus:ring-danger"
          >
            Retry
          </button>
        </div>
      )}

      <Notice message={notice} />

      {list.loading || links.loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
          Loading sessions…
        </div>
      ) : list.sessions.length > 0 ? (
        <SessionList
          sessions={list.sessions}
          subjects={links.subjects}
          topics={links.topics}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
        />
      ) : (
        !error && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? 'No sessions match the current filters.'
              : 'No sessions yet. Add your first study session above.'}
          </p>
        )
      )}
    </div>
  );
}
