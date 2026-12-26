import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { LeaderboardView } from '@/features/leaderboard/LeaderboardView';

export const metadata: Metadata = { title: 'Leaderboard — StudyQuest' };

export default function LeaderboardPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <LeaderboardView />
    </Suspense>
  );
}
