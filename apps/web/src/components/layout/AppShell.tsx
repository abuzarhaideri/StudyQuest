import { TimerWatcher } from '@/features/focus/TimerWatcher';
import { StorageGate } from '@/features/settings/storage/StorageGate';
import { AppNav } from './AppNav';
import { ConnectionNotice } from './ConnectionNotice';
import { UpdatePrompt } from './UpdatePrompt';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-primary text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:px-4 focus:py-2"
      >
        Skip to main content
      </a>
      <AppNav />
      <div className="pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:pl-56">
        <header className="border-b border-border bg-card px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] lg:hidden">
          <span className="text-lg font-bold text-primary">StudyQuest</span>
        </header>
        <ConnectionNotice />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-5xl px-4 pb-28 pt-6 focus:outline-none lg:px-8 lg:pb-12"
        >
          <StorageGate>
            <TimerWatcher />
            {children}
          </StorageGate>
        </main>
      </div>
      <UpdatePrompt />
    </>
  );
}
