'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnline } from '@/hooks/useOnline';

/**
 * Offline indicator. The live region is added on the first loss of connection and
 * filled one step later: screen readers only announce changes inside a region that
 * already exists. It then stays, so the return of the connection is announced too.
 */
export function ConnectionNotice() {
  const online = useOnline();
  const [needed, setNeeded] = useState(false);
  const [announced, setAnnounced] = useState<'offline' | 'online' | null>(null);

  useEffect(() => {
    if (!online) setNeeded(true);
  }, [online]);

  useEffect(() => {
    if (!needed) return;
    const timer = setTimeout(() => setAnnounced(online ? 'online' : 'offline'), 100);
    return () => clearTimeout(timer);
  }, [needed, online]);

  if (!needed) return null;

  return (
    <div role="status">
      {announced === 'offline' && (
        <p className="flex items-center justify-center gap-2 border-b border-border bg-muted px-4 py-2 text-center text-sm text-foreground">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold">You&apos;re offline.</strong> Everything
            except leaderboards and groups still works.
          </span>
        </p>
      )}
      {announced === 'online' && (
        <span className="sr-only">You&apos;re back online.</span>
      )}
    </div>
  );
}
