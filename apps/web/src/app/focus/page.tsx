import type { Metadata } from 'next';
import { TimerView } from '@/features/focus/TimerView';

export const metadata: Metadata = {
  title: 'Focus Timer — StudyQuest',
  description: 'Timestamp-based focus timer (30, 45, 60, 90 min).',
};

export default function FocusPage() {
  return (
    <div>
      <TimerView />
    </div>
  );
}
