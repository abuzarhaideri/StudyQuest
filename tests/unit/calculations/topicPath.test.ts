import { describe, expect, it } from 'vitest';
import {
  groupBySubject,
  inPathOrder,
  matchesFilter,
  pathWindow,
  topicState,
} from '../../../apps/web/src/lib/calculations/topicPath';
import type { TopicRow } from '../../../apps/web/src/lib/calculations/topicSheet';
import {
  CHECKPOINT_KEYS,
  type CheckpointKey,
  type Subject,
} from '../../../apps/web/src/lib/db/schema';

const CREATED = '2026-01-01T00:00:00.000Z';
const subject = (id: string): Subject => ({
  id,
  name: id,
  color: null,
  createdAt: CREATED,
});

function row(
  id: string,
  done: readonly CheckpointKey[] = [],
  {
    lastDay = null,
    createdAt = CREATED,
    subjectId = 'maths',
  }: {
    lastDay?: string | null;
    createdAt?: string;
    subjectId?: string;
  } = {},
): TopicRow {
  return {
    topic: {
      id,
      subjectId,
      name: id,
      note: null,
      createdAt,
      checkpoints: {
        earlyBird: done.includes('earlyBird'),
        intermediate: done.includes('intermediate'),
        revisionDone: done.includes('revisionDone'),
        pro: done.includes('pro'),
      },
    },
    subject: subject(subjectId),
    checkpointsDone: done.length,
    minutes: 0,
    lastDay,
  };
}

const ids = (rows: readonly TopicRow[]) => rows.map(({ topic }) => topic.id);

describe('topicState', () => {
  it('is started by a checkpoint or by study time, and finished by all four', () => {
    expect(topicState(row('a'))).toBe('new');
    expect(topicState(row('a', ['pro']))).toBe('started');
    expect(topicState(row('a', [], { lastDay: '2026-01-02' }))).toBe('started');
    expect(topicState(row('a', CHECKPOINT_KEYS))).toBe('finished');
  });
});

describe('matchesFilter', () => {
  const rows = [
    row('new'),
    row('studied', [], { lastDay: '2026-01-02' }),
    row('begun', ['earlyBird', 'intermediate']),
    row('revised', ['earlyBird', 'revisionDone']),
    row('finished', CHECKPOINT_KEYS),
  ];
  it.each([
    ['all', ['new', 'studied', 'begun', 'revised', 'finished']],
    ['revise', ['studied', 'begun']],
    ['new', ['new']],
    ['finished', ['finished']],
  ] as const)('%s', (filter, expected) => {
    expect(ids(rows.filter((each) => matchesFilter(each, filter)))).toEqual(expected);
  });
});

describe('inPathOrder', () => {
  it('is the order the topics were added in, and leaves the input alone', () => {
    const rows = [
      row('b', [], { createdAt: '2026-01-02T00:00:00.000Z' }),
      row('d'),
      row('c'),
    ];
    expect(ids(inPathOrder(rows))).toEqual(['c', 'd', 'b']);
    expect(ids(rows)).toEqual(['b', 'd', 'c']);
  });
});

describe('groupBySubject', () => {
  it('has every subject, with its topics in order and how many are finished', () => {
    const groups = groupBySubject(
      [
        row('b', CHECKPOINT_KEYS),
        row('x', [], { subjectId: 'physics' }),
        row('a', ['pro']),
      ],
      [subject('maths'), subject('physics'), subject('empty')],
    );
    expect(
      groups.map((group) => [group.subject.id, ids(group.rows), group.finished]),
    ).toEqual([
      ['maths', ['a', 'b'], 1],
      ['physics', ['x'], 0],
      ['empty', [], 0],
    ]);
  });
});

describe('pathWindow', () => {
  it.each([
    ['a short path from its start', 5, 4, 12, 0],
    ['the start of a long path', 30, 1, 12, 0],
    ['two topics before the next one', 30, 10, 12, 8],
    ['the end without a gap', 30, 29, 12, 18],
  ])('shows %s', (_, count, nextIndex, size, expected) => {
    expect(pathWindow(count, nextIndex, size)).toBe(expected);
  });
});
