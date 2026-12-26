import type { Metadata } from 'next';
import { ProfileView } from '@/features/profile/ProfileView';

export const metadata: Metadata = {
  title: 'Profile — StudyQuest',
};

/** The user's own record; nobody else can open it. */
export default function ProfilePage() {
  return <ProfileView />;
}
