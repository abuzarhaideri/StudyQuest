import {
  BookOpen,
  Calendar,
  ClipboardList,
  Home,
  Settings,
  Timer,
  TrendingUp,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone bottom bar; the rest are under More. */
  primary?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Home', icon: Home, primary: true },
  { href: '/sessions', label: 'Sessions', icon: Calendar, primary: true },
  { href: '/subjects', label: 'Subjects', icon: BookOpen, primary: true },
  { href: '/focus', label: 'Focus', icon: Timer, primary: true },
  { href: '/exams', label: 'Exams', icon: ClipboardList },
  { href: '/analytics', label: 'Analytics', icon: TrendingUp },
  { href: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { href: '/groups', label: 'Groups', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function isActive(href: string, pathname: string): boolean {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
}
