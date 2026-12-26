'use client';

import { useCallback } from 'react';
import { getDb } from '@/lib/db/db';
import {
  addSubject,
  deleteSubjectWithSnapshots,
  updateSubject,
  type SubjectInput,
  type SubjectPatch,
} from '@/lib/db/subjects';
import {
  useSubjectsAndTopics,
  type SubjectsAndTopics,
} from '../../study/hooks/useSubjectsAndTopics';

export interface UseSubjectsState extends SubjectsAndTopics {
  add: (input: SubjectInput) => Promise<void>;
  update: (id: string, patch: SubjectPatch) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** Every subject with its topics, plus subject changes (Requirements 4.1-4.3). */
export function useSubjects(): UseSubjectsState {
  const state = useSubjectsAndTopics();
  const { reload } = state;

  const add = useCallback(
    async (input: SubjectInput) => {
      await addSubject(getDb(), input);
      await reload();
    },
    [reload],
  );

  const update = useCallback(
    async (id: string, patch: SubjectPatch) => {
      await updateSubject(getDb(), id, patch);
      await reload();
    },
    [reload],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteSubjectWithSnapshots(getDb(), id);
      await reload();
    },
    [reload],
  );

  return { ...state, add, update, remove };
}
