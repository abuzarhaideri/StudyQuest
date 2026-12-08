import type { Metadata } from 'next';
import { SubjectDetailView } from '@/features/subjects/SubjectDetailView';

export const metadata: Metadata = {
  title: 'Subject Detail — StudyQuest',
};

interface PageProps {
  params: Promise<{ id: string }>;
}

/**
 * Subject detail route (Requirements 4.4–4.9).
 * Server component shell; detail view is a client component (IndexedDB access).
 */
export default async function SubjectDetailPage({ params }: PageProps) {
  const { id } = await params;
  return <SubjectDetailView subjectId={id} />;
}
