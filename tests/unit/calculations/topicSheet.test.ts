import { describe, expect, it } from 'vitest';
import {
  buildTopicSheet,
  tallyCheckpoints,
} from '../../../apps/web/src/lib/calculations/topicSheet';
import type { CheckpointKey, Subject, Topic } from '../../../apps/web/src/lib/db/schema';
import { makeSession } from '../helpers/history';

const createdAt = '2024-01-01T00:00:00.000Z';
const subject = (id: string): Subject => ({ id, name: id, color: null, createdAt });
const topic = (id: string, subjectId: string, done: CheckpointKey[] = []): Topic => ({
  id,
  subjectId,
  name: id,
  note: null,
  checkpoints: {
    earlyBird: done.includes('earlyBird'),
    intermediate: done.includes('intermediate'),
    revisionDone: done.includes('revisionDone'),
    pro: done.includes('pro'),
  },
  createdAt,
});
const study = (start: string, durationMin: number, topicId: string | null) =>
  makeSession({
    id: start,
    startedAtUtc: `${start}:00.000Z`,
    durationMin,
    subjectId: 'bio',
    topicId,
  });

describe('buildTopicSheet', () => {
  it('has the study time and the last day of every topic', () => {
    const { rows } = buildTopicSheet(
      [study('2024-06-01T10:00', 60, 'cells'), study('2024-06-03T10:00', 30, 'genes')],
      [subject('bio')],
      ['zygote', 'cells', 'algae', 'genes'].map((id) => topic(id, 'bio')),
    );
    expect(
      rows.map(({ topic: { id }, minutes, lastDay }) => [id, minutes, lastDay]),
    ).toEqual([
      ['zygote', 0, null],
      ['cells', 60, '2024-06-01'],
      ['algae', 0, null],
      ['genes', 30, '2024-06-03'],
    ]);
  });

  it('gives overlapping time to the session that started first', () => {
    const { rows, subjectMinutes } = buildTopicSheet(
      [study('2024-06-01T10:00', 60, 'cells'), study('2024-06-01T10:30', 60, 'genes')],
      [subject('bio')],
      [topic('cells', 'bio'), topic('genes', 'bio')],
    );
    expect(rows.map(({ topic: { id }, minutes }) => [id, minutes])).toEqual([
      ['cells', 60],
      ['genes', 30],
    ]);
    expect(subjectMinutes.get('bio')).toBe(90);
  });

  it('dates a topic whose only session lies within another one', () => {
    const { rows } = buildTopicSheet(
      [study('2024-06-01T10:00', 90, 'cells'), study('2024-06-01T10:30', 30, 'genes')],
      [subject('bio')],
      [topic('cells', 'bio'), topic('genes', 'bio')],
    );
    expect(rows[1]).toMatchObject({ minutes: 0, lastDay: '2024-06-01' });
  });

  it('counts sessions without a topic for the subject only', () => {
    const { rows, subjectMinutes } = buildTopicSheet(
      [study('2024-06-01T10:00', 45, null)],
      [subject('bio'), subject('art')],
      [topic('cells', 'bio')],
    );
    expect(rows[0]?.minutes).toBe(0);
    expect([...subjectMinutes]).toEqual([['bio', 45]]);
  });

  it('dates a session that ran past midnight by its last day', () => {
    const { rows } = buildTopicSheet(
      [study('2024-06-01T23:30', 60, 'cells')],
      [subject('bio')],
      [topic('cells', 'bio')],
    );
    expect(rows[0]).toMatchObject({ minutes: 60, lastDay: '2024-06-02' });
  });

  it('leaves out topics whose subject is gone', () => {
    expect(buildTopicSheet([], [], [topic('cells', 'bio')]).rows).toEqual([]);
  });
});

it('tallies checkpoints', () => {
  const { rows } = buildTopicSheet(
    [],
    [subject('bio')],
    [
      topic('a', 'bio', ['earlyBird', 'intermediate', 'revisionDone', 'pro']),
      topic('b', 'bio', ['pro']),
      topic('c', 'bio'),
    ],
  );
  expect(tallyCheckpoints(rows)).toEqual({ finished: 1, done: 5, possible: 12 });
  expect(tallyCheckpoints([])).toEqual({ finished: 0, done: 0, possible: 0 });
});
