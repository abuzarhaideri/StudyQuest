import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { RegisterView } from '@/features/authentication/AccountForms';

export const metadata: Metadata = { title: 'Create an account — StudyQuest' };

export default function RegisterPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <RegisterView />
    </Suspense>
  );
}
