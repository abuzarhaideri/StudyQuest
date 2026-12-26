import { Flame } from 'lucide-react';
import { formatDays } from '@/lib/calculations/format';

/** Current streak beside the navigation; nothing until it is known. */
export function StreakBadge({ days }: { days: number | null }) {
  if (days === null) return null;
  return (
    <span
      className={`inline-flex items-center gap-2 whitespace-nowrap font-medium ${
        days > 0 ? '' : 'text-muted-foreground'
      }`}
    >
      <Flame className={`h-4 w-4 ${days > 0 ? 'text-streak' : ''}`} aria-hidden="true" />
      <span className="sr-only">Current streak: </span>
      {formatDays(days)}
    </span>
  );
}
