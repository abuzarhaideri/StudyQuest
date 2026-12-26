/** The fictional people around the persona. The server only knows their daily totals. */
import { addDays, localDayOf, type DailySummary } from '@studyquest/shared';
import { createRandom } from './random';

export interface Person {
  username: string;
  displayName: string;
  relation: 'friend' | 'incoming-request' | 'stranger';
  inGroup: boolean;
  /** Days since they joined. */
  days: number;
  /** Length of the run of goal days that ended yesterday. */
  streak: number;
  /** Share of the other days on which they reach the goal. */
  goalChance: number;
  /** Shortest and longest other day, in minutes. */
  usual: readonly [min: number, max: number];
}

export const GROUP_NAME = 'JEE Morning Batch';

export const PEOPLE: readonly Person[] = [
  {
    username: 'aarav_m',
    displayName: 'Aarav Mehta',
    relation: 'friend',
    inGroup: true,
    days: 310,
    streak: 23,
    goalChance: 0.42,
    usual: [120, 350],
  },
  {
    username: 'meera_k',
    displayName: 'Meera Krishnan',
    relation: 'friend',
    inGroup: true,
    days: 325,
    streak: 5,
    goalChance: 0.36,
    usual: [150, 355],
  },
  {
    username: 'kabir_s',
    displayName: 'Kabir Singh',
    relation: 'friend',
    inGroup: true,
    days: 210,
    streak: 3,
    goalChance: 0.24,
    usual: [60, 320],
  },
  {
    username: 'ananya_r',
    displayName: 'Ananya Rao',
    relation: 'friend',
    inGroup: false,
    days: 150,
    streak: 0,
    goalChance: 0.16,
    usual: [30, 240],
  },
  {
    username: 'zoya_k',
    displayName: 'Zoya Khan',
    relation: 'incoming-request',
    inGroup: false,
    days: 120,
    streak: 8,
    goalChance: 0.26,
    usual: [90, 330],
  },
  {
    username: 'rohan_d',
    displayName: 'Rohan Das',
    relation: 'stranger',
    inGroup: true,
    days: 85,
    streak: 1,
    goalChance: 0.14,
    usual: [40, 300],
  },
  {
    username: 'ishaan_p',
    displayName: 'Ishaan Patel',
    relation: 'stranger',
    inGroup: false,
    days: 40,
    streak: 0,
    goalChance: 0.05,
    usual: [15, 150],
  },
];

export function summariesOf(person: Person, nowMs: number, tz: string): DailySummary[] {
  const today = localDayOf(nowMs, tz);
  const random = createRandom(person.days * 1000 + person.streak);
  const summaries: DailySummary[] = [];
  for (let daysAgo = person.days; daysAgo > 0; daysAgo--) {
    const inStreak = daysAgo <= person.streak;
    const beforeStreak = daysAgo === person.streak + 1;
    if (!inStreak && random.chance(0.1)) continue;
    const reachesGoal = inStreak || (!beforeStreak && random.chance(person.goalChance));
    const minutes = reachesGoal
      ? random.between(362, 480)
      : random.between(...person.usual);
    summaries.push({ day: addDays(today, -daysAgo), tz, minutes });
  }
  return summaries;
}
