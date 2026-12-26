/** The daily goal as four blocks of 90 minutes, filled in the order of studying (pure). */
import { QUALIFYING_MINUTES } from '@studyquest/shared';
import type { StudySession, Subject } from '../db/schema';
import { minutesBySubject } from './analytics';
import { studyFragments } from './dailyTotals';

export const BLOCK_MINUTES = 90;
const BLOCK_MS = BLOCK_MINUTES * 60_000;
const BLOCKS = QUALIFYING_MINUTES / BLOCK_MINUTES;

export interface BlockPart {
  /** Same key as `minutesBySubject` gives; one subject in a row is one part. */
  subjectKey: string;
  name: string;
  percent: number;
}

export interface StudyBlock {
  parts: BlockPart[];
  /** Whole minutes missing; 0 only for a finished block. */
  minutesLeft: number;
}

export interface StudyBlocks {
  blocks: StudyBlock[];
  finished: number;
}

/** Study time beyond the goal is in no block. Time shared by sessions counts once. */
export function buildStudyBlocks(
  sessions: readonly StudySession[],
  subjects: readonly Subject[],
  today: string,
): StudyBlocks {
  const blocks = Array.from({ length: BLOCKS }, () => ({
    parts: [] as (BlockPart & { ms: number })[],
    ms: 0,
  }));

  let index = 0;
  for (const fragment of studyFragments(sessions)) {
    if (fragment.day !== today) continue;
    const [subject] = minutesBySubject([fragment], subjects);
    let left = fragment.endMs - fragment.startMs;
    while (left > 0 && subject) {
      const block = blocks[index];
      if (!block) break;
      const ms = Math.min(left, BLOCK_MS - block.ms);
      const last = block.parts[block.parts.length - 1];
      if (last?.subjectKey === subject.key) last.ms += ms;
      else
        block.parts.push({ subjectKey: subject.key, name: subject.name, percent: 0, ms });
      block.ms += ms;
      left -= ms;
      if (block.ms === BLOCK_MS) index += 1;
    }
  }

  return {
    blocks: blocks.map(({ parts, ms }) => ({
      parts: parts.map(({ ms: partMs, ...part }) => ({
        ...part,
        percent: (partMs / BLOCK_MS) * 100,
      })),
      minutesLeft: Math.ceil((BLOCK_MS - ms) / 60_000),
    })),
    finished: index,
  };
}
