'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { useSubjectDetail } from './hooks/useSubjectDetail';
import { SubjectDetail } from './SubjectDetail';

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

/**
 * Reads the subject id from the fragment (`/subjects/detail#<id>`). Browsers never send
 * the fragment, so the id stays on this device, and one static page serves every
 * subject, also offline.
 */
export function SubjectDetailView() {
  // Subscribed, because Next may update the address only after the first render.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => null,
  );
  if (hash === null) return <SubjectDetailLoading />;
  const id = hash.slice(1);
  // Another id is another subject: remount so no form state carries over.
  return <SubjectById key={id} id={id} />;
}

function SubjectById({ id }: { id: string }) {
  const detail = useSubjectDetail(id);

  if (detail.error) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-lg border border-danger bg-danger-surface p-4 text-sm text-danger"
      >
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {detail.error}
        <button
          type="button"
          onClick={() => void detail.reload()}
          className="ml-auto rounded text-xs underline focus:outline-none focus:ring-2 focus:ring-danger"
        >
          Retry
        </button>
      </div>
    );
  }

  if (detail.subject === undefined) return <SubjectDetailLoading />;

  if (detail.subject === null) {
    return (
      <div className="rounded-xl border border-dashed border-border p-10 text-center">
        <h1 className="text-lg font-semibold text-foreground">Subject not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          It may have been deleted, or the link belongs to another device.
        </p>
        <Link
          href="/subjects"
          className="mt-4 inline-flex items-center gap-1.5 rounded text-sm text-primary underline focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          All subjects
        </Link>
      </div>
    );
  }

  return (
    <SubjectDetail
      subject={detail.subject}
      topics={detail.topics}
      onUpdateSubject={detail.updateSubject}
      onAddTopic={detail.addTopic}
      onUpdateTopic={detail.updateTopic}
      onDeleteTopic={detail.removeTopic}
      onToggleCheckpoint={detail.toggle}
    />
  );
}

function SubjectDetailLoading() {
  return (
    <div className="flex items-center justify-center py-12 text-muted-foreground">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
      Loading subject…
    </div>
  );
}
