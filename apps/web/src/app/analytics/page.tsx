import type { Metadata } from 'next';
import { AnalyticsView } from '@/features/analytics/AnalyticsView';

export const metadata: Metadata = {
  title: 'Analytics — StudyQuest',
};

/**
 * Analytics route (Requirements 7.1–7.3, 7.5–7.7).
 * Server component shell; view is a client component (IndexedDB access).
 */
export default function AnalyticsPage() {
  return <AnalyticsView />;
}
