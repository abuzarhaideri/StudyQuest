import { describe, expect, it } from 'vitest';
import type { StudySession } from '../../../apps/web/src/lib/db/schema';
import { buildStudyBlocks } from '../../../apps/web/src/lib/calculations/studyBlocks';
import { makeSession } from '../helpers/history';

const TODAY = '2024-06-20';
const study = (
  time: string,
  durationMin: number,
  subject: string | null = null,
  day = TODAY,
): StudySession =>
  makeSession({
    startedAtUtc: `${day}T${time}:00.000Z`,
    durationMin,
    subjectNameSnapshot: subject,
  });
const build = (...sessions: StudySession[]) => buildStudyBlocks(sessions, [], TODAY);
const summary = ({ blocks }: ReturnType<typeof build>) =>
  blocks.map(({ parts, minutesLeft }) => [
    parts.map(({ name, percent }) => `${name} ${Math.round(percent)}`).join(', '),
    minutesLeft,
  ]);

describe('buildStudyBlocks', () => {
  it('starts the day with four empty blocks of 90 minutes', () => {
    const result = build();
    expect(result.finished).toBe(0);
    expect(summary(result)).toEqual([
      ['', 90],
      ['', 90],
      ['', 90],
      ['', 90],
    ]);
  });

  it('fills them in the order of studying, across the edges of a block', () => {
    const result = build(study('12:00', 60, 'Physics'), study('06:00', 120, 'Maths'));
    expect(result.finished).toBe(2);
    expect(summary(result)).toEqual([
      ['Maths 100', 0],
      ['Maths 33, Physics 67', 0],
      ['', 90],
      ['', 90],
    ]);
  });

  it('joins sessions of the same subject that follow each other', () => {
    const result = build(study('06:00', 20, 'Maths'), study('09:00', 25, 'Maths'));
    expect(summary(result)[0]).toEqual(['Maths 50', 45]);
  });

  it('counts time shared by sessions once and leaves other days out', () => {
    const result = build(
      study('06:00', 60),
      study('06:30', 60),
      study('08:00', 300, null, '2024-06-19'),
    );
    expect(result.finished).toBe(1);
    expect(summary(result)[1]).toEqual(['', 90]);
  });

  it('is full at the goal, however long the day gets', () => {
    for (const minutes of [360, 361, 700]) {
      const result = build(study('00:00', minutes));
      expect(result.finished).toBe(4);
      expect(result.blocks).toHaveLength(4);
    }
    expect(build(study('00:00', 359)).finished).toBe(3);
  });

  it('never calls a block with seconds missing finished', () => {
    const result = build(study('06:00', 89.9));
    expect(result.finished).toBe(0);
    expect(result.blocks[0]?.minutesLeft).toBe(1);
  });
});
