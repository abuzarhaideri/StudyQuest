/**
 * Preferences repository (Requirements 11.1, 11.3, 11.6). Private
 * singleton record in IndexedDB, never uploaded.
 */

import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import type { StudyQuestDatabase } from './db';
import { assertValidTimezone } from './dayKey';
import { RepositoryError } from './errors';
import { DEFAULT_PREFERENCES, type Preferences, type ThemePreference } from './schema';

const THEMES: readonly ThemePreference[] = ['light', 'dark', 'system'];

/** Reads preferences, returning (and persisting) defaults when absent. */
export async function getPreferences(
  db: StudyQuestDatabase,
): Promise<Preferences> {
  const stored = await db.preferences.get('prefs');
  if (stored) return stored;
  await db.preferences.put({ ...DEFAULT_PREFERENCES });
  return { ...DEFAULT_PREFERENCES };
}

export interface PreferencesPatch {
  theme?: ThemePreference;
  defaultTimerMin?: TimerPreset;
  timezoneOverride?: string | null;
}

export async function updatePreferences(
  db: StudyQuestDatabase,
  patch: PreferencesPatch,
): Promise<Preferences> {
  if (patch.theme !== undefined && !THEMES.includes(patch.theme)) {
    throw new RepositoryError(
      `theme must be one of: ${THEMES.join(', ')}.`,
      'VALIDATION',
    );
  }
  if (
    patch.defaultTimerMin !== undefined &&
    !TIMER_PRESETS.includes(patch.defaultTimerMin)
  ) {
    throw new RepositoryError(
      `defaultTimerMin must be one of: ${TIMER_PRESETS.join(', ')}.`,
      'VALIDATION',
    );
  }
  if (patch.timezoneOverride != null) {
    assertValidTimezone(patch.timezoneOverride);
  }

  return db.transaction('rw', db.preferences, async () => {
    const current = await getPreferences(db);
    const updated: Preferences = { ...current, ...patch, id: 'prefs' };
    await db.preferences.put(updated);
    return updated;
  });
}
