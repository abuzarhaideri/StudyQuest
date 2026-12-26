'use client';

import { useLocalQuery } from '@/hooks/useLocalQuery';
import { computeProfile } from '@/lib/calculations/profile';
import { getDb, sessionsByRange, todayLocal } from '@/lib/db';

async function loadStreak(): Promise<number> {
  const sessions = await sessionsByRange(getDb(), {});
  return computeProfile(sessions, todayLocal(), Date.now()).currentStreak;
}

/** The current streak in days. Null until known, and if it cannot be read. */
export function useStreak(): number | null {
  return useLocalQuery(loadStreak, 'The streak could not be loaded.').data;
}
