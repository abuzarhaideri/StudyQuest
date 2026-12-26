'use client';

import { useCallback } from 'react';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { upcomingExams, type Exam } from '@/lib/db';
import { getDb } from '@/lib/db/db';
import { todayLocal } from '@/lib/db/dayKey';
import type { CheckpointKey, Subject } from '@/lib/db/schema';
import { sessionsByRange } from '@/lib/db/sessions';
import { listSubjects, updateSubject, type SubjectPatch } from '@/lib/db/subjects';
import {
  addTopic,
  deleteTopicWithSnapshots,
  listTopics,
  toggleCheckpoint,
  updateTopic,
  type TopicPatch,
} from '@/lib/db/topics';
import { buildTopicSheet, type TopicRow } from '@/lib/calculations/topicSheet';

export interface SubjectDetailData {
  subject: Subject;
  /** All subjects, for switching between them. */
  subjects: Subject[];
  rows: TopicRow[];
  /** All study time of the subject, with or without a topic. */
  minutes: number;
  nextExam: Exam | null;
  today: string;
}

export interface SubjectActions {
  updateSubject: (patch: SubjectPatch) => Promise<void>;
  addTopic: (input: { name: string; note: string }) => Promise<void>;
  updateTopic: (id: string, patch: TopicPatch) => Promise<void>;
  removeTopic: (id: string) => Promise<void>;
  setCheckpoint: (id: string, key: CheckpointKey, done: boolean) => Promise<void>;
}

export interface UseSubjectDetailState {
  /** Null until loaded; its `detail` is null when no such subject exists. */
  data: { detail: SubjectDetailData | null } | null;
  error: string | null;
  retry: () => void;
  /** Each resolves once `data` shows the change. */
  actions: SubjectActions;
}

async function load(subjectId: string): Promise<SubjectDetailData | null> {
  const db = getDb();
  const [subjects, topics, sessions, exams] = await Promise.all([
    listSubjects(db),
    listTopics(db),
    // Every session: overlapping time is shared out between all of them.
    sessionsByRange(db, {}),
    upcomingExams(db),
  ]);
  const subject = subjects.find(({ id }) => id === subjectId);
  if (!subject) return null;
  const sheet = buildTopicSheet(sessions, subjects, topics);
  return {
    subject,
    subjects,
    rows: sheet.rows.filter((row) => row.subject.id === subjectId),
    minutes: sheet.subjectMinutes.get(subjectId) ?? 0,
    nextExam: exams.find((exam) => exam.subjectId === subjectId) ?? null,
    today: todayLocal(),
  };
}

/** One subject and its topics (Requirements 4.4-4.9). */
export function useSubjectDetail(subjectId: string): UseSubjectDetailState {
  const read = useCallback(async () => ({ detail: await load(subjectId) }), [subjectId]);
  const { data, error, retry, refresh } = useLocalQuery(
    read,
    'This subject could not be loaded.',
  );

  async function change(write: Promise<unknown>) {
    await write;
    await refresh();
  }

  return {
    data,
    error,
    retry,
    actions: {
      updateSubject: (patch) => change(updateSubject(getDb(), subjectId, patch)),
      addTopic: ({ name, note }) => change(addTopic(getDb(), { subjectId, name, note })),
      updateTopic: (id, patch) => change(updateTopic(getDb(), id, patch)),
      removeTopic: (id) => change(deleteTopicWithSnapshots(getDb(), id)),
      setCheckpoint: (id, key, done) => change(toggleCheckpoint(getDb(), id, key, done)),
    },
  };
}
