'use client';

import { useEffect, useState } from 'react';
import { getDb, type Preferences } from '@/lib/db';
import { observePreferences } from '@/lib/db/preferences';

/** Live preferences, also updated from other tabs. Null until first read. */
export function usePreferences(): Preferences | null {
  const [preferences, setPreferences] = useState<Preferences | null>(null);

  useEffect(
    () =>
      observePreferences(
        getDb(),
        setPreferences,
        // StorageGate reports storage failures; defaults apply meanwhile.
        () => undefined,
      ),
    [],
  );

  return preferences;
}
