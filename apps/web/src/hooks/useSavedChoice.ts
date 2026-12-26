'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * Shows a choice at once while it is being saved. `saved` is the stored value and
 * takes over when it changes; a failed save returns to it and rejects.
 */
export function useSavedChoice<T>(
  saved: T | null,
  save: (value: T) => Promise<unknown>,
): [value: T | null, choose: (value: T) => Promise<void>] {
  const [unsaved, setUnsaved] = useState<{ value: T } | null>(null);

  useEffect(() => setUnsaved(null), [saved]);

  const choose = useCallback(
    async (value: T) => {
      setUnsaved({ value });
      try {
        await save(value);
      } catch (error) {
        setUnsaved(null);
        throw error;
      }
    },
    [save],
  );

  return [unsaved ? unsaved.value : saved, choose];
}
