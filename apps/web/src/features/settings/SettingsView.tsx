import { AccountSection } from '@/features/authentication/AccountSection';
import { AppearanceSection } from './AppearanceSection';
import { DataSection } from './DataSection';
import { TimerSection } from './TimerSection';

export function SettingsView() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Preferences are stored on this device only.
        </p>
      </div>
      <AppearanceSection />
      <TimerSection />
      <AccountSection />
      <DataSection />
    </div>
  );
}
