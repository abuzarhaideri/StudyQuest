/** Today's sessions as blocks on a line from morning to midnight (pure). */
import { dayEndUtcMs, dayStartUtcMs } from '@studyquest/shared';
import type { StudySession, Subject } from '../db/schema';
import { minutesBySubject, type SubjectMinutes } from './analytics';
import { studyFragments } from './dailyTotals';

const HOUR_MS = 3_600_000;
/** The line starts here unless somebody studied earlier. */
const USUAL_START_HOUR = 6;

export interface DayBlock {
  /** Same key as in `subjects`, so that both get the same colour. */
  subjectKey: string;
  startMs: number;
  endMs: number;
  /** Position and size in percent of the line. */
  left: number;
  width: number;
}

export interface DayLine {
  blocks: DayBlock[];
  subjects: SubjectMinutes[];
  /** Every three hours, as instants. */
  ticks: { atMs: number; left: number }[];
  nowLeft: number;
}

export function buildDayLine(
  sessions: readonly StudySession[],
  subjects: readonly Subject[],
  today: string,
  tz: string,
  nowMs: number,
): DayLine {
  const fragments = studyFragments(sessions).filter(({ day }) => day === today);
  const dayStart = dayStartUtcMs(today, tz);
  const end = dayEndUtcMs(today, tz);
  const firstMs = fragments[0]?.startMs ?? Infinity;
  const usualStart = dayStart + USUAL_START_HOUR * HOUR_MS;
  // Whole steps of three hours, so that the labels stay on round hours.
  const start =
    firstMs >= usualStart
      ? usualStart
      : dayStart +
        Math.max(0, Math.floor((firstMs - dayStart) / (3 * HOUR_MS))) * 3 * HOUR_MS;
  // Sessions recorded in another timezone can reach past either end.
  const percent = (ms: number) =>
    (Math.min(Math.max(ms, start), end) - start) / ((end - start) / 100);

  const ticks: DayLine['ticks'] = [];
  // The day clocks are set back is 25 hours long: no label right before the last one.
  for (let atMs = start; atMs < end - 1.5 * HOUR_MS; atMs += 3 * HOUR_MS) {
    ticks.push({ atMs, left: percent(atMs) });
  }
  ticks.push({ atMs: end, left: 100 });

  return {
    blocks: fragments.map((fragment) => ({
      subjectKey: minutesBySubject([fragment], subjects)[0]?.key ?? 'none',
      startMs: fragment.startMs,
      endMs: fragment.endMs,
      left: percent(fragment.startMs),
      width: percent(fragment.endMs) - percent(fragment.startMs),
    })),
    subjects: minutesBySubject(fragments, subjects),
    ticks,
    nowLeft: percent(nowMs),
  };
}
