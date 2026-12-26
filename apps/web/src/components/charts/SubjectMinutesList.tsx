import type { SubjectMinutes } from '@/lib/calculations/analytics';
import { formatMinutes } from '@/lib/calculations/format';

/**
 * Horizontal bars per subject, as a plain list: names stay readable at any length
 * and the values are text, so no separate table is needed (7.2).
 */
export function SubjectMinutesList({ subjects }: { subjects: SubjectMinutes[] }) {
  const longest = Math.max(1, ...subjects.map(({ minutes }) => minutes));
  return (
    <ul className="space-y-3" aria-label="Study time by subject">
      {subjects.map(({ key, name, detached, minutes }) => (
        <li key={key} className="text-sm">
          <div className="flex items-baseline justify-between gap-4">
            <span className="min-w-0 break-words text-foreground">
              {name}
              {detached && (
                <span className="ml-2 text-xs text-muted-foreground">
                  (deleted subject)
                </span>
              )}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {formatMinutes(minutes)}
            </span>
          </div>
          <div
            className="mt-1 h-2 rounded-r bg-primary"
            style={{ width: `${(minutes / longest) * 100}%` }}
            aria-hidden="true"
          />
        </li>
      ))}
    </ul>
  );
}
