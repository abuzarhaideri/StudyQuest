import { describe, expect, it } from 'vitest';
import { suggestTopic } from '../../../apps/web/src/lib/calculations/studyNext';
import type { TopicRow } from '../../../apps/web/src/lib/calculations/topicSheet';

function row(
  id: string,
  subjectId: string,
  lastDay: string | null,
  checkpointsDone = 1,
  createdAt = '2024-01-01T00:00:00.000Z',
): TopicRow {
  return {
    topic: {
      id,
      subjectId,
      name: id,
      note: null,
      checkpoints: {
        earlyBird: true,
        intermediate: false,
        revisionDone: false,
        pro: false,
      },
      createdAt,
    },
    subject: { id: subjectId, name: subjectId, color: null, createdAt },
    checkpointsDone,
    minutes: 0,
    lastDay,
  };
}
const next = (rows: TopicRow[], exam: string | null = null) =>
  suggestTopic(rows, exam)?.topic.id ?? null;

describe('suggestTopic', () => {
  it('has nothing to say without unfinished topics', () => {
    expect(next([])).toBeNull();
    expect(next([row('done', 'maths', '2024-06-01', 4)])).toBeNull();
  });

  it('picks the topic studied longest ago, and before that one never studied', () => {
    const rows = [row('new', 'maths', '2024-06-19'), row('old', 'bio', '2024-06-01')];
    expect(next(rows)).toBe('old');
    expect(next([...rows, row('never', 'bio', null)])).toBe('never');
  });

  it('puts the subject of the next exam first', () => {
    const rows = [row('never', 'bio', null), row('recent', 'maths', '2024-06-19')];
    expect(next(rows, 'maths')).toBe('recent');
    expect(next(rows, 'physics')).toBe('never');
  });

  it('moves on when the subject of the exam is finished', () => {
    const rows = [row('done', 'maths', null, 4), row('open', 'bio', '2024-06-19')];
    expect(next(rows, 'maths')).toBe('open');
  });

  it('keeps to the order in which topics were added, and leaves the list as it is', () => {
    const rows = [
      row('second', 'bio', null, 0, '2024-02-02T00:00:00.000Z'),
      row('first', 'bio', null, 0, '2024-02-01T00:00:00.000Z'),
    ];
    expect(next(rows)).toBe('first');
    expect(rows.map(({ topic }) => topic.id)).toEqual(['second', 'first']);
  });
});
