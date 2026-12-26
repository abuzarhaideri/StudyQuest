import type { Metadata } from 'next';
import { OfflineView } from './OfflineView';

export const metadata: Metadata = {
  title: 'Offline — StudyQuest',
  robots: { index: false },
};

/** Shown by the service worker for pages it has not stored (12.5). */
export default function OfflinePage() {
  return <OfflineView />;
}
