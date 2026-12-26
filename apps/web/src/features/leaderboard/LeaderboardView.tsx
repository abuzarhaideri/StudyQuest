'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import type { Account, LeaderboardEntry } from '@studyquest/shared';
import { cloudApi } from '@/lib/api';
import { buttonClass } from '@/components/ui/buttonStyles';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { CloudData } from '@/features/authentication/CloudData';
import { CloudGate } from '@/features/authentication/CloudGate';
import { SyncStatusLine } from '@/features/sync/SyncStatusLine';
import { LeaderboardTable, SelfReportedNote } from './LeaderboardTable';
import { useLeaderboard } from './useLeaderboard';

const PAGE_SIZE = 25;

const TABS = [
  { id: 'friends', label: 'Friends' },
  { id: 'global', label: 'Global' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function LeaderboardView() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Leaderboard"
        description="A day with 6 hours of study earns 10 XP, every 7 days in a row another 50."
      />
      <CloudGate purpose="see the leaderboards">
        {(account) => <Leaderboards account={account} />}
      </CloudGate>
    </div>
  );
}

function Leaderboards({ account }: { account: Account }) {
  const [tab, setTab] = useState<TabId>('friends');
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const index = TABS.findIndex(({ id }) => id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="space-y-4">
      <div className="border-b border-border">
        <div
          role="tablist"
          aria-label="Leaderboard"
          onKeyDown={onKeyDown}
          className="flex gap-2"
        >
          {TABS.map(({ id, label }) => {
            const selected = id === tab;
            return (
              <button
                key={id}
                ref={(element) => {
                  tabRefs.current[id] = element;
                }}
                type="button"
                role="tab"
                id={`leaderboard-tab-${id}`}
                aria-selected={selected}
                aria-controls="leaderboard-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(id)}
                className={`-mb-px min-h-11 rounded-t-lg border-b-2 px-3 text-[0.9375rem] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                  selected
                    ? 'border-primary font-semibold text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div
        role="tabpanel"
        id="leaderboard-panel"
        aria-labelledby={`leaderboard-tab-${tab}`}
        className="space-y-4"
      >
        {tab === 'global' ? (
          <GlobalBoard account={account} />
        ) : (
          <FriendsBoard account={account} />
        )}
      </div>
      <SelfReportedNote />
      <SyncStatusLine />
    </div>
  );
}

function GlobalBoard({ account }: { account: Account }) {
  const [page, setPage] = useState(0);
  /** Pages known to exist. Kept while another page loads, so the pager stays in place. */
  const [pageCount, setPageCount] = useState(1);
  const load = useCallback(async () => {
    // One more than shown, to know whether there is a next page.
    const result = await cloudApi.globalLeaderboard(PAGE_SIZE + 1, page * PAGE_SIZE);
    setPageCount(page + (result.entries.length > PAGE_SIZE ? 2 : 1));
    return result;
  }, [page]);
  const board = useLeaderboard(load);

  return (
    <>
      <CloudData query={board} loadingLabel="Loading the global leaderboard">
        {({ entries, month }) =>
          entries.length > 0 ? (
            <LeaderboardTable
              caption={`Global leaderboard, page ${page + 1}`}
              entries={entries.slice(0, PAGE_SIZE)}
              month={month}
              ownUsername={account.username}
            />
          ) : (
            <EmptyState title="No one is on this page" />
          )
        }
      </CloudData>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {board.data && <RefreshButton onClick={board.reload} busy={board.loading} />}
        {/* Outside CloudData: unmounting the pager while loading would drop focus. */}
        {(page > 0 || pageCount > 1) && (
          <nav aria-label="Leaderboard pages" className="ml-auto flex items-center gap-3">
            <PagerButton
              label="Previous page"
              icon={ChevronLeft}
              onClick={() => setPage(page - 1)}
              disabled={board.loading || page === 0}
            />
            <span className="text-sm text-muted-foreground">Page {page + 1}</span>
            <PagerButton
              label="Next page"
              icon={ChevronRight}
              onClick={() => setPage(page + 1)}
              disabled={board.loading || page + 1 >= pageCount}
            />
          </nav>
        )}
      </div>
    </>
  );
}

/** Stays focusable while it does nothing: a disabled button would drop focus. */
function PagerButton({
  label,
  icon: Icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (!disabled) onClick();
      }}
      aria-disabled={disabled || undefined}
      aria-label={label}
      className={`${buttonClass('secondary')} aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

const PLACE = new Intl.PluralRules('en-US', { type: 'ordinal' });
const SUFFIX: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'st',
  two: 'nd',
  few: 'rd',
};

/** Where the user stands among friends, in one sentence. */
function Standing({
  entries,
  ownUsername,
}: {
  entries: readonly LeaderboardEntry[];
  ownUsername: string;
}) {
  const index = entries.findIndex(({ username }) => username === ownUsername);
  const own = entries[index];
  if (!own || entries.length < 2) return null;
  const place = `${own.rank}${SUFFIX[PLACE.select(own.rank)] ?? 'th'}`;
  const above = entries[index - 1];
  const gap = above ? above.xp - own.xp : 0;
  return (
    <p className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
      You are {place} of {entries.length}
      {above && (
        <span className="font-normal text-muted-foreground">
          {gap > 0
            ? `, ${gap.toLocaleString('en-US')} XP behind ${above.displayName}`
            : `, level on XP with ${above.displayName}`}
        </span>
      )}
    </p>
  );
}

function FriendsBoard({ account }: { account: Account }) {
  const board = useLeaderboard(cloudApi.friendsLeaderboard);
  return (
    <CloudData query={board} loadingLabel="Loading the friends leaderboard">
      {({ entries, month }) => (
        <>
          <Standing entries={entries} ownUsername={account.username} />
          <LeaderboardTable
            caption="Friends leaderboard"
            entries={entries}
            month={month}
            ownUsername={account.username}
          />
          {entries.length <= 1 && (
            <p className="text-sm text-muted-foreground">
              Add friends to compare yourself with them.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <RefreshButton onClick={board.reload} busy={board.loading} />
            <Link href="/friends" className={buttonClass('secondary')}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Manage friends
            </Link>
          </div>
        </>
      )}
    </CloudData>
  );
}

function RefreshButton({
  onClick,
  busy,
}: {
  onClick: () => Promise<void>;
  busy: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (!busy) void onClick();
      }}
      aria-disabled={busy || undefined}
      className={`${buttonClass('secondary')} aria-disabled:opacity-60`}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      Refresh
    </button>
  );
}
