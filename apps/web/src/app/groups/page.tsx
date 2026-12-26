import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { GroupsView } from '@/features/groups/GroupsView';

export const metadata: Metadata = { title: 'Groups — StudyQuest' };

export default function GroupsPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <GroupsView />
    </Suspense>
  );
}
