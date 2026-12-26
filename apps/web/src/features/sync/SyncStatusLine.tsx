'use client';

import { AlertCircle, CheckCircle2, Clock, CloudOff, RefreshCw } from 'lucide-react';
import type { SyncState } from '@/lib/api/sync';
import { formatTime } from '@/lib/calculations/format';
import { runtimeTimezone } from '@/lib/db/dayKey';
import { useSync } from './SyncProvider';

const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;

function describe(sync: SyncState): { icon: typeof Clock; text: string } {
  const { phase, pending, rejected, resumeAt } = sync;
  const after =
    resumeAt === null ? '' : ` after ${formatTime(resumeAt, runtimeTimezone())}`;
  switch (phase) {
    case 'checking':
      return { icon: RefreshCw, text: 'Checking your daily totals…' };
    case 'syncing':
      return { icon: RefreshCw, text: `Sending daily totals: ${days(pending)} left…` };
    case 'synced':
      return rejected > 0
        ? {
            icon: AlertCircle,
            text: `Synced, except ${days(rejected)} that the server did not accept.`,
          }
        : { icon: CheckCircle2, text: 'Synced: your daily totals are up to date.' };
    case 'waiting':
      return {
        icon: Clock,
        text: `Pending: ${days(pending)} still to send. Only a few totals can be sent per day; the next goes out${after}.`,
      };
    case 'offline':
      return {
        icon: CloudOff,
        text: `Pending: ${days(pending)} to send when you are back online.`,
      };
    case 'retrying':
      return {
        icon: AlertCircle,
        text: `Paused: the server can't be reached. ${days(pending)} to send, next try${after}.`,
      };
    case 'limited':
      return {
        icon: Clock,
        text: `Paused: today's limit for updates is reached. ${days(pending)} to send, continues${after}.`,
      };
    case 'storage-error':
      return {
        icon: AlertCircle,
        text: `Paused: your daily totals could not be read on this device. Next try${after}.`,
      };
  }
}

/** One line about the background sync. Not a live region: it would talk all day. */
export function SyncStatusLine() {
  const { sync, retryNow } = useSync();
  if (!sync) return null;
  const { icon: Icon, text } = describe(sync);
  const canRetry = sync.phase === 'retrying' || sync.phase === 'storage-error';
  return (
    <p
      data-testid="sync-status"
      className="flex items-start gap-2 text-sm text-muted-foreground"
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {text}{' '}
        {canRetry && (
          <button
            type="button"
            onClick={retryNow}
            className="rounded font-medium text-foreground underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Try now
          </button>
        )}
      </span>
    </p>
  );
}
