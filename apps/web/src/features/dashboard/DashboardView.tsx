'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BookOpen, Plus } from 'lucide-react';
import { CARD, Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FloatingError } from '@/components/ui/FloatingError';
import { Notice } from '@/components/ui/Notice';
import { PageHeader } from '@/components/ui/PageHeader';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { SubjectForm } from '@/features/subjects/SubjectForm';
import { automaticColor } from '@/features/subjects/subjectColors';
import { TopicForm } from '@/features/subjects/TopicForm';
import { countdown, formatDay } from '@/lib/calculations/format';
import { tallyCheckpoints } from '@/lib/calculations/topicSheet';
import { getDb } from '@/lib/db';
import { addSubject } from '@/lib/db/subjects';
import { userMessage } from '@/lib/db/errors';
import type { CheckpointKey } from '@/lib/db/schema';
import { addTopic, toggleCheckpoint } from '@/lib/db/topics';
import { Checklist } from './Checklist';
import { useDashboard, type DashboardData } from './hooks/useDashboard';
import { StudyCalendar } from './StudyCalendar';
import { LastDays, TodayCard } from './Today';

/** Focus returns to these buttons when the form they opened closes. */
const ADD_SUBJECT_ID = 'add-subject';
const ADD_TOPIC_ID = 'add-topic';

/** Topics of all subjects, with the forms to add either (4.1, 4.4, 4.8). */
function Topics({
  data: { subjects, rows, next, today },
  refresh,
  onOpenForm,
}: {
  data: DashboardData;
  /** Resolves once `data` shows what was stored. */
  refresh: () => Promise<void>;
  onOpenForm: () => void;
}) {
  const [form, setForm] = useState<'subject' | 'topic' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The list starts over with what was added in view, whatever was filtered. */
  const [added, setAdded] = useState({ count: 0, subjectId: '' });
  const { finished, done, possible } = tallyCheckpoints(rows);

  function open(next: 'subject' | 'topic') {
    setNotice(null);
    setError(null);
    onOpenForm();
    setForm(next);
  }

  function showAdded(text: string, subjectId: string) {
    setForm(null);
    setNotice(text);
    setAdded(({ count }) => ({ count: count + 1, subjectId }));
  }

  async function toggle(topicId: string, key: CheckpointKey, done: boolean) {
    // The notice stays: without it the list would move up under the pointer.
    setError(null);
    try {
      await toggleCheckpoint(getDb(), topicId, key, done);
      await refresh();
    } catch (err) {
      setError(userMessage(err, 'The checkpoint could not be saved.'));
    }
  }

  const messages = form !== null || notice !== null;

  return (
    <Card
      id="topics"
      title="Topics"
      description={
        possible > 0
          ? `${finished} of ${rows.length} finished, ${done} of ${possible} checkpoints`
          : undefined
      }
      actions={
        form === null && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              id={ADD_SUBJECT_ID}
              onClick={() => open('subject')}
              className={buttonClass('secondary')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add subject
            </button>
            {subjects.length > 0 && (
              <button
                type="button"
                id={ADD_TOPIC_ID}
                onClick={() => open('topic')}
                className={buttonClass('secondary')}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add topic
              </button>
            )}
          </div>
        )
      }
      flush
    >
      {/* Not `space-y`: the notice is there without being visible. */}
      <div
        className={`flex flex-col gap-4 ${messages ? 'px-5 pt-4' : ''} ${messages && rows.length === 0 ? 'pb-4' : ''}`}
      >
        {form === 'subject' && (
          <div className="rounded-lg border border-border p-4">
            <SubjectForm
              title="Add subject"
              level={3}
              nameLabel="New subject name"
              submitLabel="Add subject"
              automaticColor={automaticColor(subjects)}
              returnFocusTo={ADD_SUBJECT_ID}
              failureMessage="The subject could not be added."
              onSave={async (input) => {
                const { id } = await addSubject(getDb(), input);
                showAdded(`Added subject "${input.name.trim()}".`, id);
              }}
              onCancel={() => setForm(null)}
            />
          </div>
        )}
        {form === 'topic' && (
          <div className="rounded-lg border border-border p-4">
            <TopicForm
              title="Add topic"
              level={3}
              nameLabel="New topic name"
              noteLabel="New topic notes (optional)"
              submitLabel="Add topic"
              subjects={subjects}
              returnFocusTo={ADD_TOPIC_ID}
              failureMessage="The topic could not be added."
              onSave={async (input) => {
                await addTopic(getDb(), input);
                showAdded(`Added topic "${input.name.trim()}".`, input.subjectId);
              }}
              onCancel={() => setForm(null)}
            />
          </div>
        )}
        <Notice message={notice} />
        <FloatingError message={error} onDismiss={() => setError(null)} />
        {subjects.length === 0 && form === null && (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            No subjects yet. Add one with its topics to see how far you are with each of
            them.
          </p>
        )}
      </div>
      {subjects.length > 0 && (
        <Checklist
          key={added.count}
          startOver={added.count > 0}
          subjects={subjects}
          rows={rows}
          firstSubjectId={added.subjectId || (next?.subject.id ?? null)}
          today={today}
          onToggle={toggle}
        />
      )}
    </Card>
  );
}

/** Before anything was recorded or set up. */
function Welcome({ onAdded }: { onAdded: (notice: string) => void }) {
  const [adding, setAdding] = useState(false);
  if (adding) {
    return (
      <div className={`${CARD} max-w-xl p-5`}>
        <SubjectForm
          title="Add subject"
          nameLabel="New subject name"
          submitLabel="Add subject"
          automaticColor={automaticColor([])}
          returnFocusTo={ADD_SUBJECT_ID}
          failureMessage="The subject could not be added."
          onSave={async (input) => {
            await addSubject(getDb(), input);
            onAdded(`Added subject "${input.name.trim()}".`);
          }}
          onCancel={() => setAdding(false)}
        />
      </div>
    );
  }
  return (
    <EmptyState
      icon={BookOpen}
      title="No study sessions yet"
      description="Run the focus timer, enter a session you already finished, or set up your subjects first. If you have a backup from another device or browser, restore it in Settings."
      action={
        <>
          <Link href="/focus" className={buttonClass()}>
            Start the focus timer
          </Link>
          <Link href="/sessions" className={buttonClass('secondary')}>
            Add your first session
          </Link>
          <button
            type="button"
            id={ADD_SUBJECT_ID}
            onClick={() => setAdding(true)}
            className={buttonClass('secondary')}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add subject
          </button>
        </>
      }
    />
  );
}

/** The countdown to the next exam is the headline, if there is one (2.1). */
function headline({ nextExam, today }: DashboardData, started: boolean): string {
  if (nextExam) {
    const left = countdown(nextExam.examDateLocal, today);
    if (left === 'today') return `Today: ${nextExam.title}`;
    return `${left.replace(/^in /, '')} to ${nextExam.title}`;
  }
  return started ? 'Today' : 'Welcome to StudyQuest';
}

export function DashboardView() {
  const { data, error, retry, refresh } = useDashboard();
  /** Outside the welcome, which the first subject replaces by the topics. */
  const [notice, setNotice] = useState<string | null>(null);

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Home" />
        {error ? (
          <ErrorState message={error} onRetry={retry} />
        ) : (
          <LoadingSkeleton label="Loading your topics" rows={4} />
        )}
      </div>
    );
  }

  const { nextExam, today } = data;
  const started = data.hasSessions || data.subjects.length > 0;
  const date = formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' });
  return (
    // Not `space-y`: the notice is there without being visible.
    <div className="flex flex-col gap-6">
      <PageHeader
        title={headline(data, started)}
        description={
          nextExam
            ? `${date}. The exam is on ${formatDay(nextExam.examDateLocal)}.`
            : date
        }
      />
      <Notice message={notice} />
      {started ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_18.5rem]">
          <TodayCard data={data} />
          <LastDays {...data} />
          <Topics data={data} refresh={refresh} onOpenForm={() => setNotice(null)} />
          <div className="min-w-0">
            <StudyCalendar calendar={data.month} today={today} />
          </div>
        </div>
      ) : (
        <Welcome onAdded={setNotice} />
      )}
    </div>
  );
}
