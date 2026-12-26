import { describe, expect, it } from 'vitest';
import {
  computeCheckpointRatios,
  subjectProgress,
} from '../../../apps/web/src/lib/calculations/subjectProgress';
import {
  EMPTY_CHECKPOINTS,
  type Checkpoints,
  type Subject,
  type Topic,
} from '../../../apps/web/src/lib/db/schema';

const createdAt = '2024-01-01T00:00:00.000Z';
const subject = (id: string, name: string): Subject => ({
  id,
  name,
  color: null,
  createdAt,
});
const topic = (
  subjectId: string,
  name: string,
  done: Partial<Checkpoints> = {},
): Topic => ({
  id: name,
  subjectId,
  name,
  note: null,
  checkpoints: { ...EMPTY_CHECKPOINTS, ...done },
  createdAt,
});

describe('computeCheckpointRatios (4.8)', () => {
  it('is zero without topics', () => {
    expect(computeCheckpointRatios([])).toEqual({
      perCheckpoint: { earlyBird: 0, intermediate: 0, revisionDone: 0, pro: 0 },
      overall: 0,
    });
  });

  it('is the share of topics per checkpoint, and of all checkpoints overall', () => {
    const topics = [
      topic('m', 'a', { earlyBird: true, pro: true }),
      topic('m', 'b', { earlyBird: true }),
    ];
    expect(computeCheckpointRatios(topics)).toEqual({
      perCheckpoint: { earlyBird: 1, intermediate: 0, revisionDone: 0, pro: 0.5 },
      overall: 3 / 8,
    });
  });
});

describe('subjectProgress (7.2)', () => {
  it('groups topics by subject, sorts by name and skips subjects without topics', () => {
    const progress = subjectProgress(
      [subject('p', 'Physics'), subject('e', 'Empty'), subject('m', 'Maths')],
      [topic('m', 'Sets'), topic('p', 'Optics', { pro: true }), topic('m', 'Algebra')],
    );
    expect(
      progress.map((p) => [p.subject.name, p.topics.map((t) => t.name), p.overall]),
    ).toEqual([
      ['Maths', ['Algebra', 'Sets'], 0],
      ['Physics', ['Optics'], 0.25],
    ]);
  });
});
