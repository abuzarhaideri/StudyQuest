import { Check, Minus } from 'lucide-react';
import {
  CHECKPOINT_LABELS,
  CHECKPOINT_ORDER,
} from '@/features/subjects/checkpoints/CheckpointToggles';
import type { SubjectProgress } from '@/lib/calculations/subjectProgress';

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function SubjectCheckpoints({ progress }: { progress: SubjectProgress }) {
  const { subject, topics, perCheckpoint, overall } = progress;
  return (
    <div
      className="relative overflow-x-auto rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary"
      role="region"
      aria-label={`${subject.name} checkpoints`}
      tabIndex={0}
    >
      <table className="w-full text-sm">
        <caption className="px-3 py-2 text-left font-semibold text-foreground">
          {subject.name}
          <span className="ml-2 font-normal text-muted-foreground">
            {percent(overall)} complete
          </span>
        </caption>
        <thead className="text-xs text-muted-foreground">
          <tr className="border-t border-border">
            <th scope="col" className="py-2 pl-3 pr-1 text-left font-medium">
              Topic
            </th>
            {CHECKPOINT_ORDER.map((key) => (
              <th key={key} scope="col" className="px-0.5 py-2 font-medium">
                {CHECKPOINT_LABELS[key]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {topics.map((topic) => (
            <tr key={topic.id} className="border-t border-border">
              <th
                scope="row"
                className="min-w-16 break-words py-2 pl-3 pr-1 text-left font-normal text-foreground"
              >
                {topic.name}
              </th>
              {CHECKPOINT_ORDER.map((key) => {
                const done = topic.checkpoints[key];
                const Icon = done ? Check : Minus;
                return (
                  <td key={key} className="px-0.5 py-2 text-center">
                    <Icon
                      className={`mx-auto h-4 w-4 ${done ? 'text-primary' : 'text-muted-foreground'}`}
                      aria-hidden="true"
                    />
                    <span className="sr-only">{done ? 'Done' : 'Not done'}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot className="text-muted-foreground">
          <tr className="border-t border-border">
            <th scope="row" className="py-2 pl-3 pr-1 text-left font-medium">
              Topics done
            </th>
            {CHECKPOINT_ORDER.map((key) => (
              <td key={key} className="px-0.5 py-2 text-center tabular-nums">
                {percent(perCheckpoint[key])}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Which checkpoints each topic has reached, independent of the date range (7.2, 4.8). */
export function CheckpointOverview({ progress }: { progress: SubjectProgress[] }) {
  if (progress.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Add topics to your subjects to follow their checkpoints here.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {progress.map((entry) => (
        <SubjectCheckpoints key={entry.subject.id} progress={entry} />
      ))}
    </div>
  );
}
