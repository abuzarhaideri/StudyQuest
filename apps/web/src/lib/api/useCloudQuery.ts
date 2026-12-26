'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './errors';

export interface CloudQuery<T> {
  /** Null until loaded. Kept when a later reload fails. */
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Loads from the API; `load` must keep its identity until something else is wanted. */
export function useCloudQuery<T>(load: () => Promise<T>): CloudQuery<T> {
  const [result, setResult] = useState<{ load: unknown; data: T | null; error: unknown }>(
    { load, data: null, error: null },
  );
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const data = await load();
      if (request !== latest.current) return;
      setResult({ load, data, error: null });
    } catch (error) {
      if (request !== latest.current) return;
      // Without access any more, what was loaded before must go too (10.5).
      const gone =
        error instanceof ApiError &&
        (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');
      setResult((previous) => ({
        load,
        data: gone || previous.load !== load ? null : previous.data,
        error,
      }));
    }
    setLoading(false);
  }, [load]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  // Data of the previous page or tab is not shown under the new heading.
  const current = result.load === load;
  return {
    data: current ? result.data : null,
    error: current ? result.error : null,
    loading,
    reload,
  };
}
