'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { CloudOff, LogIn, WifiOff } from 'lucide-react';
import type { Account } from '@studyquest/shared';
import { useOnline } from '@/hooks/useOnline';
import { buttonClass } from '@/components/ui/buttonStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { useAuth } from './AuthProvider';
import { withReturnPath } from './returnPath';

/**
 * Shows its content only to a signed-in user with a connection; everyone else sees
 * what is missing and what to do about it (9.4, 12.4, 15.2). Needs a Suspense
 * boundary because it reads the query string.
 */
export function CloudGate({
  purpose,
  children,
}: {
  /** Completes "Sign in to …". */
  purpose: string;
  children: (account: Account) => React.ReactNode;
}) {
  const { state, recheck } = useAuth();
  const online = useOnline();

  if (state.status === 'not-configured') return <NotConfigured />;

  if (!online) {
    return (
      <EmptyState
        icon={WifiOff}
        title="You're offline"
        description={`Connect to the internet to ${purpose}. Your study sessions, timer and statistics keep working, and new totals are sent once you are back online.`}
      />
    );
  }

  switch (state.status) {
    case 'loading':
      return <LoadingSkeleton label="Checking your account" />;
    case 'unknown':
      return (
        <ErrorState
          title="The server can't be reached"
          message="Leaderboards, friends and groups are unavailable right now. Everything on this device keeps working."
          onRetry={() => void recheck()}
        />
      );
    case 'signed-out':
      return <SignInPrompt purpose={purpose} expired={state.expired} />;
    case 'signed-in':
      return <div key={state.account.id}>{children(state.account)}</div>;
  }
}

export function NotConfigured() {
  return (
    <EmptyState
      icon={CloudOff}
      title="Online features are not set up"
      description="This copy of StudyQuest is not connected to a server, so there are no accounts, leaderboards, friends or groups. Everything else works and stays on this device."
      action={
        <Link href="/" className={buttonClass('secondary')}>
          Go to your dashboard
        </Link>
      }
    />
  );
}

function SignInPrompt({ purpose, expired }: { purpose: string; expired: boolean }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const here = query ? `${pathname}?${query}` : pathname;
  return (
    <EmptyState
      icon={LogIn}
      title={expired ? 'Your session has expired' : `Sign in to ${purpose}`}
      description={
        expired
          ? `Sign in again to ${purpose}. Nothing on this device was lost.`
          : 'An account is only needed for leaderboards, friends and groups. Everything else works without one.'
      }
      action={
        <>
          <Link href={withReturnPath('/login', here)} className={buttonClass()}>
            Sign in
          </Link>
          <Link
            href={withReturnPath('/register', here)}
            className={buttonClass('secondary')}
          >
            Create an account
          </Link>
        </>
      }
    />
  );
}
