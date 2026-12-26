'use client';

import { useState } from 'react';
import { Edit2, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatDay, formatTime } from '@/lib/calculations/format';
import { userMessage } from '@/lib/db/errors';
import type { StudySession, Subject, Topic } from '@/lib/db/schema';
import type { SessionPatch } from '@/lib/db/sessions';
import { SessionForm } from './SessionForm';
import { formatDuration, sessionLabel } from './sessionTimes';

interface SessionListProps {
  sessions: StudySession[];
  subjects: Subject[];
  topics: Topic[];
  onUpdate: (session: StudySession, patch: SessionPatch) => Promise<void>;
  onDelete: (session: StudySession) => Promise<void>;
}

/** Subject and topic names; deleted ones come from the session's snapshot (4.10). */
function linkedNames(
  session: StudySession,
  subjects: Subject[],
  topics: Topic[],
): { text: string; detached: boolean } {
  const names: string[] = [];
  let detached = false;
  const add = (live: string | undefined, snapshot: string | null) => {
    if (live !== undefined) {
      names.push(live);
    } else if (snapshot !== null) {
      names.push(`${snapshot} (deleted)`);
      detached = true;
    }
  };
  add(
    subjects.find((s) => s.id === session.subjectId)?.name,
    session.subjectNameSnapshot,
  );
  add(topics.find((t) => t.id === session.topicId)?.name, session.topicNameSnapshot);
  return { text: names.join(' · ') || 'No subject', detached };
}

const BADGE =
  'ml-2 inline-block rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground';

/** Session rows with inline editing and confirmed deletion (3.4, 3.5, 4.10). */
export function SessionList({
  sessions,
  subjects,
  topics,
  onUpdate,
  onDelete,
}: SessionListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<StudySession | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function confirmDelete(session: StudySession) {
    try {
      await onDelete(session);
    } catch (err) {
      setDeleteError(userMessage(err, 'The session could not be deleted.'));
    }
    // Closed last, so that focus is not handed back to a row that is about to go.
    setDeleting(null);
  }

  return (
    <div className="space-y-4">
      {deleteError && (
        <p role="alert" className="text-sm text-danger">
          {deleteError}
        </p>
      )}

      <ul className="space-y-3" aria-label="Session list">
        {sessions.map((session) => {
          if (editingId === session.id) {
            return (
              <li key={session.id}>
                <SessionForm
                  session={session}
                  subjects={subjects}
                  topics={topics}
                  onSubmit={async (patch) => {
                    await onUpdate(session, patch);
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            );
          }

          const startMs = Date.parse(session.startedAtUtc);
          const start = formatTime(startMs, session.tz);
          const end = formatTime(startMs + session.durationMin * 60_000, session.tz);
          const names = linkedNames(session, subjects, topics);
          const label = sessionLabel(session);

          return (
            <li key={session.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-card-foreground">
                    {formatDay(session.dayLocal)}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {start} – {end}{' '}
                    <span className="font-medium text-foreground">
                      ({formatDuration(session.durationMin)})
                    </span>
                  </p>
                  <p className="mt-1 break-words text-sm text-muted-foreground">
                    {names.text}
                    {names.detached && <span className={BADGE}>Detached</span>}
                    {session.source === 'timer' && <span className={BADGE}>Timer</span>}
                  </p>
                  {session.note && (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm text-card-foreground">
                      {session.note}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    id={`edit-session-${session.id}`}
                    onClick={() => setEditingId(session.id)}
                    aria-label={`Edit session on ${label}`}
                    className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleting(session);
                      setDeleteError(null);
                    }}
                    aria-label={`Delete session on ${label}`}
                    className="rounded p-1.5 text-muted-foreground hover:bg-danger-surface hover:text-danger focus:outline-none focus:ring-2 focus:ring-primary transition-colors"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {deleting && (
        <ConfirmDialog
          open={true}
          title="Delete this session?"
          message={`${sessionLabel(deleting)} (${formatDuration(deleting.durationMin)}). Your totals and streak will be recalculated.`}
          confirmLabel="Delete"
          onConfirm={() => confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
          dangerous
        />
      )}
    </div>
  );
}
