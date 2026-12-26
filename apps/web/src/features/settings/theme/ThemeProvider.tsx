'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import { getDb, updatePreferences } from '@/lib/db';
import { DEFAULT_PREFERENCES, type ThemePreference } from '@/lib/db/schema';
import { usePreferences } from '@/hooks/usePreferences';
import { useSavedChoice } from '@/hooks/useSavedChoice';
import {
  applyResolvedTheme,
  DARK_QUERY,
  resolveTheme,
  type ResolvedTheme,
} from './themeScript';

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  /** Applies at once and saves; reverts and rejects if saving fails. */
  setTheme: (theme: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function subscribeToSystem(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const saveTheme = (theme: ThemePreference) => updatePreferences(getDb(), { theme });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [chosen, setTheme] = useSavedChoice(usePreferences()?.theme ?? null, saveTheme);
  const systemDark = useSyncExternalStore(
    subscribeToSystem,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );

  const theme = chosen ?? DEFAULT_PREFERENCES.theme;
  const resolvedTheme = resolveTheme(theme, systemDark);
  const takenOver = useRef(false);

  useEffect(() => {
    // Until preferences load, the inline script's result stands.
    if (chosen === null && !takenOver.current) return;
    takenOver.current = true;
    applyResolvedTheme(resolvedTheme);
  }, [chosen, resolvedTheme]);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
