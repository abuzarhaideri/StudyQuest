import { PageHeader } from '@/components/ui/PageHeader';
import { AccountSection } from '@/features/authentication/AccountSection';
import { AppearanceSection } from './AppearanceSection';
import { DataSection } from './DataSection';
import { TimerSection } from './TimerSection';

export function SettingsView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Preferences are stored on this device only."
      />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <AppearanceSection />
          <TimerSection />
          <AccountSection />
        </div>
        <div className="min-w-0 space-y-5">
          <DataSection />
        </div>
      </div>
    </div>
  );
}
