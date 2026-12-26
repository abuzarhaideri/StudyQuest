'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MoreHorizontal, Timer, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { ICON_BUTTON, buttonClass } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/authentication/AuthProvider';
import { useTimerStatus, type TimerStatus } from '@/lib/pwa/useTimerStatus';
import { BrandMark } from './Brand';
import { isActive, NAV_GROUPS, NAV_ITEMS, type NavItem } from './navItems';
import { StreakBadge } from './StreakBadge';
import { useStreak } from './useStreak';

const FOCUS =
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary';

function rowClass(active: boolean): string {
  return `flex min-h-11 items-center gap-3 rounded-md px-3 py-1 text-sm font-medium transition-colors lg:min-h-8 lg:px-2 ${FOCUS} ${
    active
      ? 'bg-highlight text-accent'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
  }`;
}

function barClass(active: boolean): string {
  return `flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-xs font-medium ${FOCUS} ${
    active ? 'font-semibold text-accent' : 'text-muted-foreground hover:text-foreground'
  }`;
}

function NavRow({
  item,
  active,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  onClick?: () => void;
}) {
  const { href, label, icon: Icon } = item;
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={rowClass(active)}
    >
      <Icon
        className="h-5 w-5 shrink-0 lg:h-[1.125rem] lg:w-[1.125rem]"
        aria-hidden="true"
      />
      {label}
    </Link>
  );
}

/** The way back to a timer that has not ended. */
function TimerLink({ status }: { status: 'running' | 'paused' }) {
  return (
    <Link href="/focus" className={`${buttonClass('secondary')} mb-3 w-full`}>
      <Timer className="h-4 w-4 text-accent" aria-hidden="true" />
      Timer {status}
    </Link>
  );
}

/** Whose device this is, above the settings: the account if there is one. */
function ProfileRow({ item, active }: { item: NavItem; active: boolean }) {
  const { state } = useAuth();
  if (state.status !== 'signed-in') return <NavRow item={item} active={active} />;
  const { displayName, username } = state.account;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      className={`${rowClass(active)} py-2`}
    >
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground"
      >
        {[...displayName][0]?.toUpperCase()}
      </span>
      <span className="min-w-0">
        <span className="sr-only">{item.label}: </span>
        <span className="block truncate font-semibold text-foreground">
          {displayName}
        </span>
        <span className="block truncate text-[0.8125rem] font-normal text-muted-foreground">
          @{username}
        </span>
      </span>
    </Link>
  );
}

/** Full navigation on the left, from the `lg` breakpoint up. */
function Sidebar({
  pathname,
  streak,
  timer,
}: {
  pathname: string;
  streak: number | null;
  timer: TimerStatus | null;
}) {
  return (
    <header
      data-app-chrome
      className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto border-r border-border bg-sidebar px-3 pb-4 pt-5 lg:flex"
    >
      <Link
        href="/"
        tabIndex={-1}
        aria-hidden="true"
        className="mb-6 flex items-center gap-3 px-2 text-[1.0625rem] font-semibold tracking-tight"
      >
        <BrandMark />
        StudyQuest
      </Link>
      <nav aria-label="Main navigation" className="flex flex-1 flex-col">
        {NAV_GROUPS.map((group) => (
          <div key={group} className="mb-6">
            <p
              id={`nav-${group}`}
              className="mb-1 px-2 text-[0.8125rem] text-muted-foreground"
            >
              {group}
            </p>
            <ul aria-labelledby={`nav-${group}`} className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => (
                <li key={item.href}>
                  <NavRow item={item} active={isActive(item, pathname)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="mt-auto">
          {pathname !== '/focus' && (timer === 'running' || timer === 'paused') && (
            <TimerLink status={timer} />
          )}
          {streak !== null && (
            <div className="mb-3 px-2 text-sm">
              <StreakBadge days={streak} />
            </div>
          )}
          <ul className="space-y-0.5 border-t border-border pt-3">
            {NAV_ITEMS.filter(({ group }) => group === undefined).map((item) => {
              const Row = item.href === '/profile' ? ProfileRow : NavRow;
              return (
                <li key={item.href}>
                  <Row item={item} active={isActive(item, pathname)} />
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </header>
  );
}

/** Name and streak above the page on phones and tablets. */
function CompactHeader({ streak }: { streak: number | null }) {
  return (
    <header
      data-app-chrome
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pb-2 pt-[calc(1rem+env(safe-area-inset-top))] lg:hidden"
    >
      <span className="flex items-center gap-2 text-[1.0625rem] font-semibold tracking-tight">
        <BrandMark className="h-7 w-7" />
        StudyQuest
      </span>
      <StreakBadge days={streak} />
    </header>
  );
}

/** Bottom bar for phones and tablets; less-used pages open in a sheet. */
function BottomNav({ pathname, timer }: { pathname: string; timer: TimerStatus | null }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const titleId = useId();
  const secondary = NAV_ITEMS.filter((item) => !item.primary);
  const inMore = secondary.some((item) => isActive(item, pathname));

  return (
    <>
      <nav
        data-app-chrome
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {NAV_ITEMS.filter((item) => item.primary).map((item) => {
            const { href, label, short, icon: Icon } = item;
            const active = isActive(item, pathname);
            const marked =
              href === '/focus' && !active && (timer === 'running' || timer === 'paused');
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={barClass(active)}
                >
                  <span className="relative">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {marked && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full border-2 border-sidebar bg-primary forced-color-adjust-none"
                      />
                    )}
                  </span>
                  <span>
                    {short ?? label}
                    {marked && <span className="sr-only"> (timer {timer})</span>}
                  </span>
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              className={barClass(inMore)}
            >
              <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <Modal
          labelledBy={titleId}
          onClose={() => setMoreOpen(false)}
          className="mb-0 mt-auto w-full max-w-full rounded-t-xl"
        >
          <div className="mx-auto max-w-xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 id={titleId} className="px-3 text-lg font-semibold">
                More pages
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className={ICON_BUTTON}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="More pages">
              <ul className="space-y-1">
                {secondary.map((item) => (
                  <li key={item.href}>
                    <NavRow
                      item={item}
                      active={isActive(item, pathname)}
                      onClick={() => setMoreOpen(false)}
                    />
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </Modal>
      )}
    </>
  );
}

export function AppNav() {
  const pathname = usePathname();
  const streak = useStreak();
  const timer = useTimerStatus();
  return (
    <>
      <Sidebar pathname={pathname} streak={streak} timer={timer} />
      <CompactHeader streak={streak} />
      <BottomNav pathname={pathname} timer={timer} />
    </>
  );
}
