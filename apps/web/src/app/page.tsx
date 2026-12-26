import type { Metadata } from 'next';
import { DashboardView } from '@/features/dashboard/DashboardView';

export const metadata: Metadata = {
  title: 'Home — StudyQuest',
};

/**
 * Home page: topics, today's goal and the month (Requirements 2.1–2.6).
 * Server component shell; view is a client component (IndexedDB access).
 */
export default function HomePage() {
  return <DashboardView />;
}
