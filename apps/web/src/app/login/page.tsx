import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { LoginView } from '@/features/authentication/AccountForms';

export const metadata: Metadata = { title: 'Sign in — StudyQuest' };

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingSkeleton />}>
      <LoginView />
    </Suspense>
  );
}
