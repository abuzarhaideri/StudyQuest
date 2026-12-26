import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { GroupDetailView } from '@/features/groups/GroupDetailView';

export const metadata: Metadata = { title: 'Group — StudyQuest' };

export default function GroupDetailPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <GroupDetailView />
    </Suspense>
  );
}
