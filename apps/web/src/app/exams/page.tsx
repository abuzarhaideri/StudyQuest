import type { Metadata } from 'next';
import { ExamsView } from '@/features/exams/ExamsView';

export const metadata: Metadata = {
  title: 'Exams — StudyQuest',
  description: 'Manage upcoming and past exams.',
};

/**
 * Exams route (Requirements 6.1–6.6).
 * Server component shell; view is a client component (IndexedDB access).
 */
export default function ExamsPage() {
  return <ExamsView />;
}
