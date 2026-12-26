import type { Metadata } from 'next';
import Link from 'next/link';
import { Compass } from 'lucide-react';
import { buttonClass } from '@/components/ui/buttonStyles';

export const metadata: Metadata = { title: 'Page not found — StudyQuest' };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <Compass className="mx-auto mb-4 h-12 w-12 text-primary" aria-hidden="true" />
      <h1 className="text-2xl font-bold text-foreground">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        The address may be mistyped, or the page may have moved.
      </p>
      <Link href="/" className={`${buttonClass()} mt-6`}>
        Go to your dashboard
      </Link>
    </div>
  );
}
