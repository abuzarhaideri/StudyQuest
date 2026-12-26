'use client';

import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { localDayOf } from '@studyquest/shared';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ICON_BUTTON, ICON_BUTTON_DANGER } from '@/components/ui/buttonStyles';
import { CARD } from '@/components/ui/Card';
import { NO_SUBJECT_COLOR, subjectColors } from '@/features/subjects/subjectColors';
import { formatDay, formatMinutes, formatTime } from '@/lib/calculations/format';
import { userMessage } from '@/lib/db/errors';
import type { StudySession, Subject, Topic } from '@/lib/db/schema';
import type { SessionPatch } from '@/lib/db/sessions';
import { SessionForm } from './SessionForm';
import { formatDuration, sessionLabel } from './sessionTimes';

interface SessionListProps {
  sessions: StudySession[];
  minutesOfDay: ReadonlyMap<string, number>;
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

const BADGE = 'inline-block rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground';

/** Sessions under the day they started on, in the order they come in. */
function byDay(sessions: readonly StudySession[]): [string, StudySession[]][] {
  const days = new Map<string, StudySession[]>();
  for (const session of sessions) {
    const ofDay = days.get(session.dayLocal);
    if (ofDay) ofDay.push(session);
    else days.set(session.dayLocal, [session]);
  }
  return [...days];
}

function SessionRow({
  session,
  names,
  color,
  onEdit,
  onDelete,
}: {
  session: StudySession;
  names: { text: string; detached: boolean };
  color: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const startMs = Date.parse(session.startedAtUtc);
  const endMs = startMs + session.durationMin * 60_000;
  const start = formatTime(startMs, session.tz);
  const end = formatTime(endMs, session.tz);
  // Its time after midnight counts for the day after.
  const pastMidnight = localDayOf(endMs - 1, session.tz) !== session.dayLocal;
  const label = sessionLabel(session);
  return (
    <div className="flex items-start gap-3 py-3 pl-5 pr-3">
      <span
        aria-hidden="true"
        className="mt-[0.9rem] h-2.5 w-2.5 shrink-0 rounded-full forced-color-adjust-none lg:mt-[0.7rem]"
        style={{ background: color }}
      />
      <div className="min-w-0 flex-1 py-2 text-[0.9375rem] lg:py-2">
        <div className="gap-x-6 sm:flex sm:items-baseline">
          <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words font-medium">{names.text}</span>
            {names.detached && <span className={BADGE}>Detached</span>}
            {session.source === 'timer' && <span className={BADGE}>Timer</span>}
          </p>
          <p className="shrink-0 text-sm tabular-nums text-muted-foreground max-sm:mt-0.5">
            {start} – {end}
            {pastMidnight && ' next day'}{' '}
            <span className="whitespace-nowrap font-medium text-foreground sm:ml-4 sm:inline-block sm:min-w-16 sm:text-right">
              {formatDuration(session.durationMin)}
            </span>
          </p>
        </div>
        {session.note && (
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {session.note}
          </p>
        )}
      </div>
      <div className="flex shrink-0">
        <button
          type="button"
          id={`edit-session-${session.id}`}
          onClick={onEdit}
          aria-label={`Edit session on ${label}`}
          className={ICON_BUTTON}
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete session on ${label}`}
          className={ICON_BUTTON_DANGER}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Session rows by day, with inline editing and confirmed deletion (3.4, 3.5, 4.10). */
export function SessionList({
  sessions,
  minutesOfDay,
  subjects,
  topics,
  onUpdate,
  onDelete,
}: SessionListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<StudySession | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const colors = subjectColors(subjects);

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

      <div role="group" aria-label="Session list" className="space-y-5">
        {byDay(sessions).map(([day, ofDay]) => (
          <section key={day} aria-labelledby={`day-${day}`} className={CARD}>
            <div className="flex items-baseline justify-between gap-4 border-b border-border px-5 py-3">
              <h2 id={`day-${day}`} className="text-[0.9375rem] font-semibold">
                {formatDay(day)}
              </h2>
              <span className="text-sm text-muted-foreground">
                {formatMinutes(minutesOfDay.get(day) ?? 0)}
              </span>
            </div>
            <ul className="divide-y divide-border">
              {ofDay.map((session) => (
                <li key={session.id}>
                  {editingId === session.id ? (
                    <SessionForm
                      bare
                      session={session}
                      subjects={subjects}
                      topics={topics}
                      onSubmit={async (patch) => {
                        await onUpdate(session, patch);
                        setEditingId(null);
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    <SessionRow
                      session={session}
                      names={linkedNames(session, subjects, topics)}
                      color={
                        (session.subjectId && colors.get(session.subjectId)) ||
                        NO_SUBJECT_COLOR
                      }
                      onEdit={() => setEditingId(session.id)}
                      onDelete={() => {
                        setDeleting(session);
                        setDeleteError(null);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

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
