'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Play } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { TEXT_LINK, buttonClass } from '@/components/ui/buttonStyles';
import { isPlainClick, openFragment } from '@/hooks/useFragment';
import { suggestTopic } from '@/lib/calculations/studyNext';
import { inPathOrder, pathWindow, topicState } from '@/lib/calculations/topicPath';
import type { TopicRow } from '@/lib/calculations/topicSheet';
import { CheckpointBars } from './checkpoints/CheckpointBars';
import { subjectPath, toFragment } from './topicAddress';

/** More than this is a wall of boxes; the table below has every topic anyway. */
const SHOWN = 12;
/** Two columns there; a path of up to eight topics is still shown whole. */
const SHOWN_ON_PHONES = 6;
const WHOLE_ON_PHONES = 8;

const STATE_TEXT = { new: 'not started', started: 'started', finished: 'finished' };

export const pathStepId = (topicId: string) => `step-${topicId}`;

function Step({
  row,
  number,
  next,
  open,
  onOpen,
  className,
}: {
  row: TopicRow;
  number: number;
  next: boolean;
  open: boolean;
  onOpen: (topicId: string) => void;
  className: string;
}) {
  const { topic, subject } = row;
  const state = topicState(row);
  let look = 'border-border hover:bg-muted';
  if (next) look = 'border-primary bg-highlight forced-colors:border-2';
  else if (open) look = 'border-input-border bg-muted';
  return (
    // The line to the step before; the list cuts off the one at the start of a row.
    <li
      className={`relative before:absolute before:-left-6 before:top-1/2 before:h-px before:w-6 before:bg-input-border/60 ${className}`}
    >
      <Link
        id={pathStepId(topic.id)}
        href={subjectPath(subject.id, topic.id)}
        aria-current={open ? 'true' : undefined}
        onClick={(event) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          onOpen(topic.id);
          openFragment(toFragment({ subjectId: subject.id, topicId: topic.id }));
        }}
        className={`flex h-full flex-col gap-1 rounded-md border px-3 pb-3 pt-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${look}`}
      >
        <span
          aria-hidden="true"
          className={`flex h-5 items-center justify-between text-xs tabular-nums ${
            next ? 'font-medium text-accent' : 'text-muted-foreground'
          }`}
        >
          {state === 'finished' ? (
            <Check className="h-4 w-4 text-accent" strokeWidth={2.5} />
          ) : (
            number
          )}
          {next && <span>Next</span>}
        </span>
        <span className="flex-1">
          <span
            className={`line-clamp-2 font-medium [overflow-wrap:anywhere] ${
              state === 'finished' ? 'text-muted-foreground' : ''
            }`}
          >
            {topic.name}
          </span>
        </span>
        <span className="mt-1">
          <CheckpointBars checkpoints={topic.checkpoints} />
        </span>
        <span className="sr-only">
          , {next ? 'next topic, ' : ''}
          {STATE_TEXT[state]}
        </span>
      </Link>
    </li>
  );
}

/** The topics of a subject in their order, and where to go on. */
export function SubjectPath({
  rows,
  openId,
  onOpen,
  hideStart,
}: {
  rows: readonly TopicRow[];
  openId: string | null;
  /** Called before a step opens its topic. */
  onOpen: (topicId: string) => void;
  /** While something else on the page has the main button. */
  hideStart: boolean;
}) {
  const [whole, setWhole] = useState(false);
  const path = inPathOrder(rows);
  const next = suggestTopic(path, null);
  const nextIndex = next ? path.indexOf(next) : 0;
  const start = whole ? 0 : pathWindow(path.length, nextIndex, SHOWN);
  const shown = whole ? path : path.slice(start, start + SHOWN);
  const phoneStart = pathWindow(path.length, nextIndex, SHOWN_ON_PHONES);
  const onPhones = (index: number) =>
    whole ||
    path.length <= WHOLE_ON_PHONES ||
    (index >= phoneStart && index < phoneStart + SHOWN_ON_PHONES);
  return (
    <Card
      id="path"
      title="Path"
      description={next ? `Next: ${next.topic.name}` : 'Every topic is finished.'}
      actions={
        next &&
        !hideStart && (
          <Link
            href={`/focus#${toFragment({ subjectId: next.subject.id, topicId: next.topic.id })}`}
            className={buttonClass()}
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Study next topic
          </Link>
        )
      }
    >
      <ol
        start={start + 1}
        aria-label="Path"
        className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-x-6 gap-y-3 overflow-hidden sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]"
      >
        {shown.map((row, index) => (
          <Step
            key={row.topic.id}
            row={row}
            number={start + index + 1}
            next={row === next}
            open={row.topic.id === openId}
            onOpen={onOpen}
            className={onPhones(start + index) ? '' : 'max-sm:hidden'}
          />
        ))}
      </ol>
      {path.length > WHOLE_ON_PHONES && (
        <button
          type="button"
          onClick={() => setWhole(!whole)}
          aria-expanded={whole}
          className={`mt-3 min-h-11 text-sm lg:min-h-8 ${TEXT_LINK} ${path.length > SHOWN ? '' : 'sm:hidden'}`}
        >
          {whole ? 'Show less' : `Show all ${path.length} topics`}
        </button>
      )}
    </Card>
  );
}
