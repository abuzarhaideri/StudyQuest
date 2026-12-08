import type { Metadata } from 'next';
import { SubjectsView } from '@/features/subjects/SubjectsView';

export const metadata: Metadata = {
  title: 'Subjects — StudyQuest',
};

/**
 * Subjects route (Requirements 4.1–4.3).
 * Server component shell; view is a client component (IndexedDB access).
 */
export default function SubjectsPage() {
  return <SubjectsView />;
}
