'use client';

import Link from 'next/link';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { CARD } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { buttonClass } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/authentication/AuthProvider';
import { withReturnPath } from '@/features/authentication/returnPath';
import { useLocalQuery } from '@/hooks/useLocalQuery';
import { formatDay, formatDays, formatMinutes } from '@/lib/calculations/format';
import { computeProfile, type ProfileStats } from '@/lib/calculations/profile';
import { getDb, sessionsByRange, todayLocal } from '@/lib/db';

async function loadProfile() {
  const sessions = await sessionsByRange(getDb(), {});
  const today = todayLocal();
  return { stats: computeProfile(sessions, today, Date.now()), today };
}

/** Name of the account, or how to get one. */
function Identity() {
  const { state } = useAuth();
  if (state.status === 'signed-in') {
    const { displayName, username } = state.account;
    return (
      <PageHeader
        title={displayName}
        description={`@${username}`}
        actions={
          <Link href="/settings#account" className={buttonClass('secondary')}>
            Edit account
          </Link>
        }
      />
    );
  }
  const signedOut = state.status === 'signed-out';
  return (
    <PageHeader
      title="Your profile"
      description={
        signedOut && 'Sign in to appear on leaderboards. Your record is here either way.'
      }
      actions={
        signedOut && (
          <Link
            href={withReturnPath('/login', '/profile')}
            className={buttonClass('secondary')}
          >
            Sign in
          </Link>
        )
      }
    />
  );
}

function Record({ stats, today }: { stats: ProfileStats; today: string }) {
  const facts: [label: string, value: string][] = [
    [formatDay(today, { month: 'long' }), formatMinutes(stats.monthMinutes)],
    ['Days studied', stats.daysStudied.toLocaleString('en-US')],
    ['Days with 6 hours or more', stats.goalDays.toLocaleString('en-US')],
    ['Current streak', formatDays(stats.currentStreak)],
    ['Longest streak', formatDays(stats.longestStreak)],
    ['XP', stats.totalXp.toLocaleString('en-US')],
  ];
  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section
          aria-labelledby="total-heading"
          className={`flex flex-col justify-center p-5 ${CARD}`}
        >
          <h2 id="total-heading" className="text-muted-foreground">
            Total study time
          </h2>
          <p className="mt-2 text-[clamp(2.75rem,8vw,3.5rem)] font-medium leading-none tracking-[-0.03em] tabular-nums">
            {formatMinutes(stats.totalMinutes)}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            {stats.firstDay === null
              ? 'It starts counting with your first session.'
              : `Since ${formatDay(stats.firstDay, { month: 'long', day: 'numeric', year: 'numeric' })}.`}
          </p>
        </section>
        <dl className={`divide-y divide-border px-5 py-1 ${CARD}`}>
          {facts.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-6 py-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="text-sm text-muted-foreground">
        Counted from the sessions on this device. Only you can see this page.
      </p>
    </>
  );
}

/** The user's own page: all hours ever studied, and what they add up to. */
export function ProfileView() {
  const { data, error, retry } = useLocalQuery(
    loadProfile,
    'Your profile could not be loaded.',
  );
  return (
    <div className="space-y-6">
      <Identity />
      {error && <ErrorState message={error} onRetry={retry} />}
      {!error && !data && <LoadingSkeleton label="Loading your profile" />}
      {data && <Record {...data} />}
    </div>
  );
}
