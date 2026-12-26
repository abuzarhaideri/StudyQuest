'use client';

import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { CARD } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { FIELD } from '@/components/ui/fieldStyles';
import { buttonClass } from '@/components/ui/buttonStyles';
import { runtimeTimezone } from '@/lib/db/dayKey';
import type { StudySession } from '@/lib/db/schema';
import type { SessionInput, SessionPatch } from '@/lib/db/sessions';
import { useSessions } from './hooks/useSessions';
import { useSubjectsAndTopics } from './hooks/useSubjectsAndTopics';
import { SessionForm } from './SessionForm';
import { SessionList } from './SessionList';
import { sessionLabel } from './sessionTimes';

const FILTER_LABEL = 'mb-1 block text-[0.8125rem] text-muted-foreground';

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
      <PageHeader
        title="Study sessions"
        description="Add sessions by hand and manage everything you have recorded."
        actions={
          !showForm && (
            <button
              type="button"
              id="add-session"
              onClick={() => setShowForm(true)}
              className={buttonClass('primary')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add session
            </button>
          )
        }
      />

      {showForm && (
        <SessionForm
          subjects={links.subjects}
          topics={links.topics}
          onSubmit={handleAdd}
          onCancel={() => setShowForm(false)}
        />
      )}

      <fieldset className={`flex flex-col gap-2 px-5 py-4 ${CARD}`}>
        <legend className="sr-only">Filter sessions</legend>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-[11rem_11rem_minmax(0,18rem)_auto]">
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
              className={FIELD}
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
              className={FIELD}
            />
          </div>
          <div className="col-span-2 min-w-0 md:col-span-1">
            <label htmlFor="filter-subject" className={FILTER_LABEL}>
              Filter by subject
            </label>
            <select
              id="filter-subject"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className={FIELD}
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
              className={`self-end justify-self-start ${buttonClass('quiet')}`}
            >
              Clear filters
            </button>
          )}
        </div>
        {invalidRange && (
          <p id="filter-range-error" role="alert" className="text-sm text-danger">
            The From date must not be after the To date. Showing all dates.
          </p>
        )}
      </fieldset>

      {error && (
        <LoadError
          message={error}
          onRetry={() => {
            void list.reload();
            void links.reload();
          }}
        />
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
          minutesOfDay={list.minutesOfDay}
          subjects={links.subjects}
          topics={links.topics}
          onUpdate={handleUpdate}
          onDelete={handleDelete}
        />
      ) : (
        !error && (
          <p className={`px-6 py-12 text-center text-sm text-muted-foreground ${CARD}`}>
            {filtered
              ? 'No sessions match the current filters.'
              : 'No sessions yet. Add your first study session above.'}
          </p>
        )
      )}
    </div>
  );
}
