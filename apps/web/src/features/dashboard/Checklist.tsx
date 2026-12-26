'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { ICON_BUTTON, pillClass } from '@/components/ui/buttonStyles';
import { subjectColors } from '@/features/subjects/subjectColors';
import { TopicTable } from '@/features/subjects/TopicTable';
import { subjectPath } from '@/features/subjects/topicAddress';
import {
  groupBySubject,
  matchesFilter,
  type SubjectTopics,
  type TopicFilter,
} from '@/lib/calculations/topicPath';
import type { TopicRow } from '@/lib/calculations/topicSheet';
import type { CheckpointKey, Subject } from '@/lib/db/schema';

const FILTERS: { value: TopicFilter; label: string; none: string }[] = [
  { value: 'all', label: 'All', none: '' },
  {
    value: 'revise',
    label: 'To revise',
    none: 'Nothing to revise. Topics you have started appear here until their revision is ticked.',
  },
  { value: 'new', label: 'Not started', none: 'You have started every topic.' },
  {
    value: 'finished',
    label: 'Finished',
    none: 'No topic has all four checkpoints yet.',
  },
];

/** Up to this many topics are all in view at first, more only for the next subject. */
const SHORT_LIST = 8;

type OnToggle = (topicId: string, key: CheckpointKey, done: boolean) => Promise<void>;

function Group({
  group: { subject, rows, finished },
  shown,
  color,
  open,
  onOpenChange,
  today,
  onToggle,
}: {
  group: SubjectTopics;
  shown: TopicRow[];
  color: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  onToggle: OnToggle;
}) {
  const panelId = `topics-of-${subject.id}`;
  return (
    <section
      aria-label={subject.name}
      className="border-t border-border first:border-t-0"
    >
      <div className="flex items-center gap-1 pr-3 hover:bg-muted/40">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => onOpenChange(!open)}
            className="flex min-h-12 w-full items-center gap-3 px-5 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary lg:min-h-11"
          >
            <ChevronRight
              aria-hidden="true"
              className={`-ml-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`}
            />
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full forced-color-adjust-none"
              style={{ background: color }}
            />
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
              {subject.name}
            </span>
            <span
              aria-hidden="true"
              className="hidden h-1 w-32 shrink-0 overflow-hidden rounded-full bg-muted forced-color-adjust-none sm:block"
            >
              <span
                className="block h-full rounded-full bg-primary"
                style={{ width: `${rows.length ? (finished / rows.length) * 100 : 0}%` }}
              />
            </span>
            <span className="min-w-10 shrink-0 text-right text-sm tabular-nums text-muted-foreground">
              {finished} / {rows.length}
              <span className="sr-only"> topics finished</span>
            </span>
          </button>
        </h3>
        <Link
          href={subjectPath(subject.id)}
          aria-label={`Open ${subject.name}`}
          className={ICON_BUTTON}
        >
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      <div id={panelId} hidden={!open}>
        {open &&
          (shown.length > 0 ? (
            <TopicTable
              caption={`Topics in ${subject.name}`}
              rows={shown}
              today={today}
              onToggle={onToggle}
              showTime={false}
            />
          ) : (
            <p className="px-5 pb-4 pl-12 text-sm text-muted-foreground">
              No topics yet. Each one gets four checkpoints and its own study time.
            </p>
          ))}
      </div>
    </section>
  );
}

interface View {
  filter: TopicFilter;
  /** Subjects opened or closed by hand. */
  opened: ReadonlyMap<string, boolean>;
  /** Ticking a topic changes what comes next, and must not close its list. */
  firstOpen: string | null;
}

/** For coming back from a topic, as long as the app stays open. */
let lastView: View | null = null;

function idsMatching(rows: readonly TopicRow[], filter: TopicFilter) {
  return new Set(
    rows.filter((row) => matchesFilter(row, filter)).map(({ topic }) => topic.id),
  );
}

/** All topics by subject, to tick off and to find what needs revision (4.5, 4.8). */
export function Checklist({
  subjects,
  rows,
  firstSubjectId,
  startOver,
  today,
  onToggle,
}: {
  subjects: readonly Subject[];
  rows: readonly TopicRow[];
  /** Its topics are in view at first; later changes of this are ignored. */
  firstSubjectId: string | null;
  /** Something was added: show it instead of what was open and filtered before. */
  startOver: boolean;
  today: string;
  onToggle: OnToggle;
}) {
  const [view, setView] = useState<View>(() => {
    // Without topics there are no filters to change it with.
    const last = startOver || rows.length === 0 ? null : lastView;
    // The subject may have been deleted meanwhile.
    const known = subjects.some(({ id }) => id === last?.firstOpen);
    return {
      filter: last?.filter ?? 'all',
      opened: last?.opened ?? new Map(),
      firstOpen: (known && last?.firstOpen) || firstSubjectId,
    };
  });
  const { opened, firstOpen } = view;
  const filter = rows.length === 0 ? 'all' : view.filter;
  useEffect(() => {
    lastView = { filter, opened, firstOpen };
  }, [filter, opened, firstOpen]);
  /** What matched when the filter was chosen, so that a ticked topic does not vanish. */
  const [matching, setMatching] = useState(() => idsMatching(rows, filter));

  const colors = subjectColors(subjects);
  const isShown = ({ topic }: TopicRow) => filter === 'all' || matching.has(topic.id);
  const groups = groupBySubject(rows, subjects)
    .map((group) => ({ group, shown: group.rows.filter(isShown) }))
    .filter(({ shown }) => filter === 'all' || shown.length > 0);

  function choose(next: TopicFilter) {
    setView({ filter: next, opened: new Map(), firstOpen });
    setMatching(idsMatching(rows, next));
  }

  return (
    <>
      {rows.length > 0 && (
        <div
          role="group"
          aria-label="Show topics"
          className="flex flex-wrap gap-2 px-5 py-4"
        >
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => choose(value)}
              className={`${pillClass(filter === value)} gap-2`}
            >
              {label}
              <span className="tabular-nums">
                {rows.filter((row) => matchesFilter(row, value)).length}
              </span>
            </button>
          ))}
        </div>
      )}
      {groups.map(({ group, shown }) => {
        const { id } = group.subject;
        return (
          <Group
            key={id}
            group={group}
            shown={shown}
            color={colors.get(id)}
            open={
              opened.get(id) ??
              (filter !== 'all' || rows.length <= SHORT_LIST || id === firstOpen)
            }
            onOpenChange={(open) =>
              setView({ filter, firstOpen, opened: new Map(opened).set(id, open) })
            }
            today={today}
            onToggle={onToggle}
          />
        );
      })}
      {groups.length === 0 && (
        <p className="border-t border-border px-6 py-10 text-center text-sm text-muted-foreground">
          {FILTERS.find(({ value }) => value === filter)?.none}
        </p>
      )}
    </>
  );
}
