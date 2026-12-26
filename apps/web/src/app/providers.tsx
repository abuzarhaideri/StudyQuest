'use client';

import { AuthProvider } from '@/features/authentication/AuthProvider';
import { ThemeProvider } from '@/features/settings/theme/ThemeProvider';
import { SyncProvider } from '@/features/sync/SyncProvider';

/** App-wide client context, wrapped around the whole page by the root layout. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SyncProvider>{children}</SyncProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
