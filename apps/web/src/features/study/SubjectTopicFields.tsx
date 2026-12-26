'use client';

import type { Subject, Topic } from '@/lib/db/schema';

/** Select value meaning "leave the deleted subject or topic as recorded". */
export const DETACHED = 'detached';

export interface DetachedNames {
  subjectName: string | null;
  topicName: string | null;
  /** The subject field value the recorded topic belongs to. */
  topicOf: string;
}

interface SubjectTopicFieldsProps {
  idPrefix: string;
  subjects: Subject[];
  topics: Topic[];
  /** A subject id, DETACHED, or '' for none. */
  subjectId: string;
  /** A topic id, DETACHED, or '' for none. */
  topicId: string;
  /** Recorded names of a deleted subject or topic, offered as a choice. */
  detached?: DetachedNames;
  onChange: (subjectId: string, topicId: string) => void;
}

const LABEL = 'mb-1 block text-sm font-medium text-foreground';
const SELECT =
  'w-full rounded-lg border border-input-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60';

/** Optional subject select with a topic select that depends on it. */
export function SubjectTopicFields({
  idPrefix,
  subjects,
  topics,
  subjectId,
  topicId,
  detached,
  onChange,
}: SubjectTopicFieldsProps) {
  const subjectTopics = topics.filter((t) => t.subjectId === subjectId);
  const detachedSubject = detached?.subjectName ?? null;
  const detachedTopicFor = (subject: string) =>
    detached?.topicOf === subject ? detached.topicName : null;
  const detachedTopic = detachedTopicFor(subjectId);
  const hasTopicChoice = subjectTopics.length > 0 || detachedTopic !== null;

  let noTopicLabel = 'No topic';
  if (subjectId === '') noTopicLabel = 'Choose a subject first';
  else if (!hasTopicChoice) noTopicLabel = 'This subject has no topics';

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor={`${idPrefix}-subject`} className={LABEL}>
          Subject <span className="text-muted-foreground">(optional)</span>
        </label>
        <select
          id={`${idPrefix}-subject`}
          value={subjectId}
          onChange={(e) => {
            const next = e.target.value;
            // Going back to the recorded subject also restores its deleted topic.
            onChange(next, detachedTopicFor(next) === null ? '' : DETACHED);
          }}
          className={SELECT}
        >
          <option value="">No subject</option>
          {detachedSubject !== null && (
            <option value={DETACHED}>{detachedSubject} (deleted)</option>
          )}
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      <div className="min-w-0">
        <label htmlFor={`${idPrefix}-topic`} className={LABEL}>
          Topic <span className="text-muted-foreground">(optional)</span>
        </label>
        <select
          id={`${idPrefix}-topic`}
          value={topicId}
          onChange={(e) => onChange(subjectId, e.target.value)}
          disabled={!hasTopicChoice}
          className={SELECT}
        >
          <option value="">{noTopicLabel}</option>
          {detachedTopic !== null && (
            <option value={DETACHED}>{detachedTopic} (deleted)</option>
          )}
          {subjectTopics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
