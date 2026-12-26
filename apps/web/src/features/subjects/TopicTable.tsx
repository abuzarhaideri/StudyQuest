import Link from 'next/link';
import { CHECKPOINT_KEYS, type CheckpointKey } from '@/lib/db/schema';
import { formatMinutes, formatRecentDay } from '@/lib/calculations/format';
import type { TopicRow } from '@/lib/calculations/topicSheet';
import { CheckpointBox } from './checkpoints/CheckpointBox';
import { CHECKPOINT_LABELS } from './checkpoints/labels';
import { isPlainClick, openFragment } from '@/hooks/useFragment';
import { subjectPath, toFragment } from './topicAddress';

export const topicLinkId = (topicId: string) => `topic-${topicId}`;

function TopicLink({
  row,
  idPrefix,
  inPlace,
  current,
  className,
  children,
}: {
  row: TopicRow;
  idPrefix: string;
  /** The page is already open: only the fragment changes. */
  inPlace: boolean;
  current: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const { topic, subject } = row;
  return (
    <Link
      id={`${idPrefix}${topicLinkId(topic.id)}`}
      href={subjectPath(subject.id, topic.id)}
      aria-current={current || undefined}
      onClick={(event) => {
        if (!inPlace || !isPlainClick(event)) return;
        event.preventDefault();
        openFragment(toFragment({ subjectId: subject.id, topicId: topic.id }));
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

/** Fixed, so that the columns of tables below each other line up. */
const CHECKPOINT_WIDTH: Record<CheckpointKey, string> = {
  earlyBird: 'w-[5.25rem]',
  intermediate: 'w-[6.25rem]',
  revisionDone: 'w-[6.75rem]',
  pro: 'w-14',
};

interface TopicTableProps {
  caption: string;
  rows: readonly TopicRow[];
  today: string;
  /** Resolves once `rows` shows the change, or saving failed. */
  onToggle: (topicId: string, key: CheckpointKey, done: boolean) => Promise<void>;
  /** Off where the topic names need the room. */
  showTime?: boolean;
  /** Set on the subject page: links open there, and this one is open. */
  selected?: { topicId: string | null };
}

/** Topics with their checkpoints, time and last day: a table, or a list on phones. */
export function TopicTable({
  caption,
  rows,
  today,
  onToggle,
  showTime = true,
  selected,
}: TopicTableProps) {
  const inPlace = selected !== undefined;
  const last = (row: TopicRow) =>
    row.lastDay === null ? 'Never' : formatRecentDay(row.lastDay, today);
  const isCurrent = (row: TopicRow) => row.topic.id === selected?.topicId;
  const head =
    'whitespace-nowrap border-b border-border bg-background/60 px-2 py-3 text-[0.8125rem] font-medium first:pl-5 last:pr-5';

  return (
    <>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-[0.9375rem] md:table">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className={`${head} text-left`}>
              Topic
            </th>
            {CHECKPOINT_KEYS.map((key) => (
              <th key={key} scope="col" className={`${head} ${CHECKPOINT_WIDTH[key]}`}>
                {CHECKPOINT_LABELS[key]}
              </th>
            ))}
            {showTime && (
              <th scope="col" className={`${head} w-20 text-right`}>
                Time
              </th>
            )}
            <th scope="col" className={`${head} w-[6.75rem] text-right`}>
              Last studied
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.topic.id}
              className={
                isCurrent(row)
                  ? '[&>*]:bg-highlight/70'
                  : '[&:not(:first-child)>*]:border-t [&>*]:border-border [&>*]:hover:bg-background/60'
              }
            >
              <th scope="row" className="p-0 text-left font-medium">
                <TopicLink
                  row={row}
                  idPrefix="row-"
                  inPlace={inPlace}
                  current={isCurrent(row)}
                  className="block break-words py-3 lg:py-2 pl-5 pr-2 [overflow-wrap:anywhere] hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  {row.topic.name}
                </TopicLink>
              </th>
              {CHECKPOINT_KEYS.map((key) => (
                <td key={key} className="px-2 text-center">
                  <CheckpointBox
                    done={row.topic.checkpoints[key]}
                    label={`${row.topic.name}: ${CHECKPOINT_LABELS[key]}`}
                    onToggle={(done) => onToggle(row.topic.id, key, done)}
                  />
                </td>
              ))}
              {showTime && (
                <td className="whitespace-nowrap px-2 text-right tabular-nums">
                  {formatMinutes(row.minutes)}
                </td>
              )}
              <td className="whitespace-nowrap pl-2 pr-5 text-right text-muted-foreground">
                {last(row)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul aria-label={caption} className="divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li key={row.topic.id}>
            <TopicLink
              row={row}
              idPrefix="item-"
              inPlace={inPlace}
              current={isCurrent(row)}
              className="block px-5 pb-1 pt-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            >
              <span className="block font-medium [overflow-wrap:anywhere]">
                {row.topic.name}
              </span>
              <span className="block text-sm text-muted-foreground">
                {row.lastDay === null
                  ? 'Not studied yet'
                  : `${formatMinutes(row.minutes)}, ${last(row)}`}
              </span>
            </TopicLink>
            <div className="grid grid-cols-2 px-3 pb-2 min-[19rem]:grid-cols-4">
              {CHECKPOINT_KEYS.map((key) => (
                <CheckpointBox
                  key={key}
                  done={row.topic.checkpoints[key]}
                  label={`${row.topic.name}: ${CHECKPOINT_LABELS[key]}`}
                  text={CHECKPOINT_LABELS[key]}
                  onToggle={(done) => onToggle(row.topic.id, key, done)}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
