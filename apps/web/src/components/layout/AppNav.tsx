'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MoreHorizontal, X } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { isActive, NAV_ITEMS, type NavItem } from './navItems';

const FOCUS = 'focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary';

function rowClass(active: boolean): string {
  return `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${FOCUS} ${
    active
      ? 'bg-primary/10 text-primary'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
  }`;
}

function barClass(active: boolean): string {
  return `flex min-h-14 w-full flex-col items-center justify-center gap-1 px-1 text-xs font-medium ${FOCUS} ${
    active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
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
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {label}
    </Link>
  );
}

/** Full navigation down the left side, from the `lg` breakpoint up. */
function SideNav({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col overflow-y-auto border-r border-border bg-card px-3 py-5 lg:flex"
    >
      <span className="mb-5 px-3 text-lg font-bold text-primary">StudyQuest</span>
      <ul className="space-y-1">
        {NAV_ITEMS.map((item) => (
          <li key={item.href}>
            <NavRow item={item} active={isActive(item.href, pathname)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Bottom bar for phones and tablets; less-used pages open in a sheet. */
function BottomNav({ pathname }: { pathname: string }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const titleId = useId();
  const secondary = NAV_ITEMS.filter((item) => !item.primary);
  const inMore = secondary.some((item) => isActive(item.href, pathname));

  return (
    <>
      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {NAV_ITEMS.filter((item) => item.primary).map(({ href, label, icon: Icon }) => {
            const active = isActive(href, pathname);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={barClass(active)}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {label}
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
          className="mb-0 mt-auto w-full max-w-full rounded-t-2xl"
        >
          <div className="mx-auto max-w-xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h2 id={titleId} className="px-3 text-base font-semibold">
                More pages
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-3 text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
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
                      active={isActive(item.href, pathname)}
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
  return (
    <>
      <SideNav pathname={pathname} />
      <BottomNav pathname={pathname} />
    </>
  );
}
