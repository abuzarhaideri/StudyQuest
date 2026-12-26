'use client';

import { useEffect, useRef, type MutableRefObject } from 'react';
import Link from 'next/link';
import { CARD } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { LoadingSkeleton } from '@/components/ui/Skeleton';
import { buttonClass } from '@/components/ui/buttonStyles';
import { useFragment } from '@/hooks/useFragment';
import { useSubjectDetail } from './hooks/useSubjectDetail';
import { SUBJECT_HEADING_ID, SubjectDetail } from './SubjectDetail';
import { TOPIC_HEADING_ID } from './TopicPanel';
import { parseFragment } from './topicAddress';

/**
 * Reads the subject, and the open topic if any, from the fragment
 * (`/subjects/detail#<subject>/<topic>`). One static page therefore serves every
 * subject, also offline, and no id leaves this device.
 */
export function SubjectDetailView() {
  const fragment = useFragment();
  const shownId = useRef<string | null>(null);
  if (fragment === null) return <LoadingSkeleton label="Loading subject" />;
  const { subjectId, topicId } = parseFragment(fragment);
  // Another id is another subject: remount so no form state carries over.
  return (
    <SubjectById key={subjectId} id={subjectId} topicId={topicId} shownId={shownId} />
  );
}

function SubjectById({
  id,
  topicId,
  shownId,
}: {
  id: string;
  topicId: string | null;
  /** The subject this page showed last. */
  shownId: MutableRefObject<string | null>;
}) {
  const { data, error, retry, actions } = useSubjectDetail(id);

  // The link that switched subjects is gone, so focus continues at the new heading.
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded) return;
    if (shownId.current !== null && shownId.current !== id) {
      const heading =
        document.getElementById(TOPIC_HEADING_ID) ??
        document.getElementById(SUBJECT_HEADING_ID);
      heading?.focus();
    }
    shownId.current = id;
  }, [loaded, id, shownId]);

  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (!data) return <LoadingSkeleton label="Loading subject" />;
  if (!data.detail) {
    return (
      <div className={`px-6 py-12 text-center ${CARD}`}>
        <h1
          id={SUBJECT_HEADING_ID}
          tabIndex={-1}
          className="text-lg font-semibold text-foreground focus:outline-none"
        >
          Subject not found
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          It may have been deleted, or the link belongs to another device.
        </p>
        <Link href="/" className={`mt-5 ${buttonClass('secondary')}`}>
          Go to all topics
        </Link>
      </div>
    );
  }
  return <SubjectDetail data={data.detail} topicId={topicId} actions={actions} />;
}
