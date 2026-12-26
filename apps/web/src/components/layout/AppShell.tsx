import { TimerWatcher } from '@/features/focus/TimerWatcher';
import { StorageGate } from '@/features/settings/storage/StorageGate';
import { AppNav } from './AppNav';
import { ConnectionNotice } from './ConnectionNotice';
import { SkipLink } from './SkipLink';
import { UpdatePrompt } from './UpdatePrompt';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SkipLink targetId="main-content" />
      <div className="pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
        <AppNav />
        {/* Room for the sidebar, which is gone while a timer runs. */}
        <div data-app-content className="lg:pl-60">
          <ConnectionNotice />
          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto max-w-6xl px-4 pb-28 pt-4 focus:outline-none sm:px-6 lg:px-8 lg:pb-16 lg:pt-8"
          >
            <StorageGate>
              <TimerWatcher />
              {children}
            </StorageGate>
          </main>
        </div>
      </div>
      <UpdatePrompt />
    </>
  );
}
