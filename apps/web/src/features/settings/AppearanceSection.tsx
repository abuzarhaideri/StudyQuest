'use client';

import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '@/lib/db/schema';
import { ChoiceGroup } from './ChoiceGroup';
import { SettingsError, SettingsSection } from './SettingsSection';
import { useTheme } from './theme/ThemeProvider';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const;

export function AppearanceSection() {
  const { theme, setTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);

  async function choose(next: ThemePreference) {
    setError(null);
    try {
      await setTheme(next);
    } catch {
      setError('Your theme could not be saved. Try again.');
    }
  }

  return (
    <SettingsSection
      id="appearance"
      title="Appearance"
      description="System follows the light or dark setting of your device."
    >
      <ChoiceGroup<ThemePreference>
        legend="Theme"
        name="theme"
        options={OPTIONS}
        value={theme}
        onChange={(next) => void choose(next)}
      />
      <SettingsError message={error} />
    </SettingsSection>
  );
}
