import { Card } from '@/components/ui/Card';

interface SettingsSectionProps {
  id: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}

export function SettingsSection(props: SettingsSectionProps) {
  return <Card {...props} />;
}

export function SettingsError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 text-sm text-danger">
      {message}
    </p>
  );
}
