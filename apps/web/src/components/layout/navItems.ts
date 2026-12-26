import {
  BookOpen,
  Calendar,
  CircleUserRound,
  ClipboardList,
  Home,
  Settings,
  Timer,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Heading it is listed under; without one it is at the bottom of the sidebar. */
  group?: 'Study' | 'Together';
  /** Shown in the phone bottom bar; the rest are under More. */
  primary?: boolean;
  /** Shorter label for the bottom bar. */
  short?: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Home', icon: Home, group: 'Study', primary: true },
  { href: '/focus', label: 'Focus', icon: Timer, group: 'Study', primary: true },
  { href: '/sessions', label: 'Sessions', icon: Calendar, group: 'Study', primary: true },
  { href: '/subjects', label: 'Subjects', icon: BookOpen, group: 'Study' },
  { href: '/exams', label: 'Exams', icon: ClipboardList, group: 'Study' },
  { href: '/analytics', label: 'Analytics', icon: TrendingUp, group: 'Study' },
  {
    href: '/leaderboard',
    label: 'Leaderboard',
    icon: Trophy,
    group: 'Together',
    primary: true,
    short: 'Ranks',
  },
  { href: '/groups', label: 'Groups', icon: Users, group: 'Together' },
  { href: '/friends', label: 'Friends', icon: UserPlus, group: 'Together' },
  { href: '/profile', label: 'Profile', icon: CircleUserRound },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export const NAV_GROUPS = ['Study', 'Together'] as const;

export function isActive({ href }: NavItem, pathname: string): boolean {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
}
