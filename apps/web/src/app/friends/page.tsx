import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { FriendsView } from '@/features/friends/FriendsView';

export const metadata: Metadata = { title: 'Friends — StudyQuest' };

export default function FriendsPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <FriendsView />
    </Suspense>
  );
}
