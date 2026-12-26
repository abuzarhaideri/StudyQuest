'use client';

import { useState } from 'react';
import { TIMER_PRESETS, type TimerPreset } from '@studyquest/shared';
import { getDb, updatePreferences } from '@/lib/db';
import { usePreferences } from '@/hooks/usePreferences';
import { useSavedChoice } from '@/hooks/useSavedChoice';
import { ChoiceGroup } from './ChoiceGroup';
import { SettingsError, SettingsSection } from './SettingsSection';

const OPTIONS = TIMER_PRESETS.map((minutes) => ({
  value: minutes,
  label: `${minutes} min`,
}));

const save = (defaultTimerMin: TimerPreset) =>
  updatePreferences(getDb(), { defaultTimerMin });

export function TimerSection() {
  const [duration, choose] = useSavedChoice(
    usePreferences()?.defaultTimerMin ?? null,
    save,
  );
  const [error, setError] = useState<string | null>(null);

  async function select(minutes: TimerPreset) {
    setError(null);
    try {
      await choose(minutes);
    } catch {
      setError('Your default duration could not be saved. Try again.');
    }
  }

  return (
    <SettingsSection
      id="timer"
      title="Focus timer"
      description="The duration that is selected when you open the timer."
    >
      <ChoiceGroup<TimerPreset>
        legend="Default focus timer duration"
        name="default-timer"
        options={OPTIONS}
        value={duration}
        onChange={(minutes) => void select(minutes)}
      />
      <SettingsError message={error} />
    </SettingsSection>
  );
}
