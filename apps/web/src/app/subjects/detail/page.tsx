import type { Metadata } from 'next';
import { SubjectDetailView } from '@/features/subjects/SubjectDetailView';

export const metadata: Metadata = {
  title: 'Subject Detail — StudyQuest',
};

/** Prerendered once for every subject (`/subjects/detail#<id>`). */
export default function SubjectDetailPage() {
  return <SubjectDetailView />;
}
