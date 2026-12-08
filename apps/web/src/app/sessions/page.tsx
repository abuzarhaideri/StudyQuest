import type { Metadata } from 'next';
import { SessionsView } from '@/features/study/SessionsView';

export const metadata: Metadata = {
  title: 'Sessions — StudyQuest',
};

/**
 * Sessions route (Requirements 3.1, 3.2, 3.5, 3.8).
 * Server component shell; view is a client component (IndexedDB access).
 */
export default function SessionsPage() {
  return <SessionsView />;
}
