import { Check, Minus } from 'lucide-react';
import { CARD } from '@/components/ui/Card';
import { CheckpointBars } from '@/features/subjects/checkpoints/CheckpointBars';
import { CHECKPOINT_LABELS } from '@/features/subjects/checkpoints/labels';
import { CHECKPOINT_KEYS } from '@/lib/db/schema';
import type { SubjectProgress } from '@/lib/calculations/subjectProgress';

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function SubjectCheckpoints({ progress }: { progress: SubjectProgress }) {
  const { subject, topics, perCheckpoint, overall } = progress;
  return (
    <section
      aria-labelledby={`checkpoints-${subject.id}`}
      className={`overflow-hidden ${CARD}`}
    >
      <h3 id={`checkpoints-${subject.id}`} className="px-5 py-3 text-lg font-semibold">
        {subject.name}{' '}
        <span className="ml-1 text-sm font-normal text-muted-foreground">
          {percent(overall)} complete
        </span>
      </h3>
      {/* On a phone the columns would leave no room for the names. */}
      <div className="border-t border-border sm:hidden">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-b border-border bg-background/60 px-5 py-3 text-[0.8125rem]">
          {CHECKPOINT_KEYS.map((key) => (
            <div key={key} className="flex justify-between gap-2">
              <dt className="text-muted-foreground">{CHECKPOINT_LABELS[key]}</dt>
              <dd className="font-medium tabular-nums">{percent(perCheckpoint[key])}</dd>
            </div>
          ))}
        </dl>
        <ul className="divide-y divide-border text-[0.9375rem]">
          {topics.map((topic) => (
            <li key={topic.id} className="flex items-center gap-4 px-5 py-3">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {topic.name}
              </span>
              <CheckpointBars checkpoints={topic.checkpoints} />
            </li>
          ))}
        </ul>
      </div>
      <table className="hidden w-full table-fixed text-sm sm:table">
        <caption className="sr-only">
          {subject.name} checkpoints, {percent(overall)} complete
        </caption>
        <thead className="bg-background/60 text-[0.8125rem] text-muted-foreground">
          <tr className="border-t border-border">
            <th scope="col" className="py-2 pl-5 pr-1 text-left font-medium">
              Topic
            </th>
            {CHECKPOINT_KEYS.map((key) => (
              <th key={key} scope="col" className="w-24 px-0.5 py-2 font-medium lg:w-32">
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
                className="min-w-16 break-words py-2 pl-5 pr-1 text-left font-normal text-foreground"
              >
                {topic.name}
              </th>
              {CHECKPOINT_KEYS.map((key) => {
                const done = topic.checkpoints[key];
                const Icon = done ? Check : Minus;
                return (
                  <td key={key} className="px-0.5 py-2 text-center">
                    <Icon
                      className={`mx-auto h-4 w-4 ${done ? 'text-accent' : 'text-muted-foreground'}`}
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
            <th scope="row" className="py-2 pl-5 pr-1 text-left font-medium">
              Topics done
            </th>
            {CHECKPOINT_KEYS.map((key) => (
              <td key={key} className="px-0.5 py-2 text-center tabular-nums">
                {percent(perCheckpoint[key])}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** Which checkpoints each topic has reached, independent of the date range (7.2, 4.8). */
export function CheckpointOverview({ progress }: { progress: SubjectProgress[] }) {
  if (progress.length === 0) {
    return (
      <p className={`px-6 py-10 text-center text-sm text-muted-foreground ${CARD}`}>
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
