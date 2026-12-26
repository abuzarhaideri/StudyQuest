/**
 * Riya Verma, who does not exist, and everything she has recorded. A pure function of the
 * time and timezone: the server gets the daily totals of the same sessions that the
 * browser stores.
 */
import { addDays, dayStartUtcMs, localDayOf, type TimerPreset } from '@studyquest/shared';
import {
  CHECKPOINT_KEYS,
  EMPTY_CHECKPOINTS,
  type Exam,
  type SessionSource,
  type StudySession,
  type Subject,
  type Topic,
} from '@/lib/db/schema';
import { createRandom, type Random } from './random';
import { SYLLABUS, type SubjectPlan, type TopicPlan } from './syllabus';

export const PERSONA = {
  username: 'riya_v',
  displayName: 'Riya Verma',
  // Opens nothing but the temporary database of the demo.
  password: 'riya-demo-2026',
};

/** About eleven months. */
export const HISTORY_DAYS = 332;
const STREAK_DAYS = 12;
const MINUTE_MS = 60_000;

export interface StudyRecords {
  subjects: Subject[];
  topics: Topic[];
  sessions: StudySession[];
  exams: Exam[];
}

interface PlannedSession {
  /** Minutes after midnight. */
  start: number;
  durationMin: number;
  source: SessionSource;
}

export function createPersona(nowMs: number, tz: string): StudyRecords {
  const today = localDayOf(nowMs, tz);
  const firstDay = addDays(today, -HISTORY_DAYS);
  const random = createRandom(2027);
  const { subjects, topics } = createSubjects(dayStartUtcMs(firstDay, tz));
  const sessions: StudySession[] = [];

  const add = (day: string, progress: number, planned: PlannedSession) => {
    const startMs = dayStartUtcMs(day, tz) + planned.start * MINUTE_MS;
    const endMs = startMs + planned.durationMin * MINUTE_MS;
    const { subject, topic } = chooseTopic(random, progress);
    const note =
      topic.sessionNotes.length > 0 && random.chance(0.07)
        ? random.pick(topic.sessionNotes)
        : null;
    if (endMs > nowMs) return;
    sessions.push({
      id: `demo-session-${sessions.length + 1}`,
      startedAtUtc: new Date(startMs).toISOString(),
      durationMin: planned.durationMin,
      subjectId: idOf(subject.name),
      topicId: idOf(topic.name),
      subjectNameSnapshot: null,
      topicNameSnapshot: null,
      tz,
      dayLocal: day,
      source: planned.source,
      note,
      createdAt: new Date(endMs).toISOString(),
    });
  };

  let week = 1;
  for (let daysAgo = HISTORY_DAYS; daysAgo > 0; daysAgo--) {
    const progress = 1 - daysAgo / HISTORY_DAYS;
    // Some weeks are lighter: school, family, tiredness.
    if (daysAgo % 7 === 0) week = random.chance(0.18) ? 0.55 : 1;
    const minutes = targetMinutes(random, daysAgo, progress, week);
    for (const planned of planDay(random, minutes)) {
      add(addDays(today, -daysAgo), progress, planned);
    }
  }
  for (const planned of TODAY) add(today, 1, planned);

  return { subjects, topics, sessions, exams: createExams(today, tz) };
}

/** A bit more than the goal, of which only what is already over gets recorded. */
const TODAY: readonly PlannedSession[] = [
  { start: 5, durationMin: 30, source: 'timer' },
  { start: 7 * 60 + 10, durationMin: 60, source: 'timer' },
  { start: 8 * 60 + 30, durationMin: 75, source: 'manual' },
  { start: 10 * 60 + 15, durationMin: 45, source: 'timer' },
  { start: 14 * 60, durationMin: 60, source: 'timer' },
  { start: 17 * 60, durationMin: 60, source: 'timer' },
  { start: 20 * 60, durationMin: 45, source: 'timer' },
];

function targetMinutes(
  random: Random,
  daysAgo: number,
  progress: number,
  week: number,
): number {
  if (daysAgo <= STREAK_DAYS) return random.between(362, 430);
  if (daysAgo === STREAK_DAYS + 1) return 210;
  if (random.chance(0.22 - 0.14 * progress)) return 0;
  const typical = 110 + 260 * progress;
  return Math.round((typical * week * random.between(65, 135)) / 100);
}

/** Sessions that add up to at least `minutes`, never past midnight. */
function planDay(random: Random, minutes: number): PlannedSession[] {
  const sessions: PlannedSession[] = [];
  let end = 0;
  for (let left = minutes; left > 0;) {
    const session = planLength(random, left);
    const gap = sessions.length === 3 ? random.between(12, 18) : random.between(3, 7);
    const start = sessions.length === 0 ? 0 : end + gap * 5;
    sessions.push({ ...session, start });
    end = start + session.durationMin;
    left -= session.durationMin;
  }
  // The busier the day, the earlier it has to begin.
  const earliest = 6 * 60;
  const latest = Math.max(earliest, 22 * 60 + 30 - end);
  const dayStart = random.between(earliest / 5, latest / 5) * 5;
  return sessions.map((session) => ({ ...session, start: dayStart + session.start }));
}

function planLength(
  random: Random,
  left: number,
): Pick<PlannedSession, 'durationMin' | 'source'> {
  if (left <= 30) return { durationMin: 30, source: 'timer' };
  if (left <= 45) return { durationMin: 45, source: 'timer' };
  if (random.chance(0.65)) {
    const preset = random.pick<TimerPreset>([45, 60, 60, 90]);
    return { durationMin: preset, source: 'timer' };
  }
  return { durationMin: random.between(10, 24) * 5, source: 'manual' };
}

/** Moves through each syllabus over the months and keeps returning to earlier topics. */
function chooseTopic(
  random: Random,
  progress: number,
): { subject: SubjectPlan; topic: TopicPlan } {
  const roll = random.between(1, 100);
  const name = roll <= 38 ? 'Mathematics' : roll <= 72 ? 'Physics' : 'Chemistry';
  const subject = SYLLABUS.find((entry) => entry.name === name);
  if (!subject) throw new Error(`${name} is not in the syllabus.`);
  const studied = subject.topics.filter(({ done }) => done > 0);
  const reached = Math.min(studied.length - 1, Math.floor(progress * studied.length));
  const current = studied[reached];
  const revises = random.chance(0.35);
  const revised = random.pick(studied.slice(0, reached + 1));
  return { subject, topic: revises || !current ? revised : current };
}

const idOf = (name: string) => `demo-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function createSubjects(startMs: number): Pick<StudyRecords, 'subjects' | 'topics'> {
  let created = 0;
  // Lists are ordered by creation time, so no two may be the same.
  const createdAt = () => new Date(startMs + created++ * 1000).toISOString();
  const subjects = SYLLABUS.map(({ name }): Subject => ({
    id: idOf(name),
    name,
    color: null,
    createdAt: createdAt(),
  }));
  const topics = SYLLABUS.flatMap((subject) =>
    subject.topics.map(({ name, done, note }): Topic => {
      const checkpoints = { ...EMPTY_CHECKPOINTS };
      for (const key of CHECKPOINT_KEYS.slice(0, done)) checkpoints[key] = true;
      return {
        id: idOf(name),
        subjectId: idOf(subject.name),
        name,
        note: note ?? null,
        checkpoints,
        createdAt: createdAt(),
      };
    }),
  );
  return { subjects, topics };
}

function createExams(today: string, tz: string): Exam[] {
  const exam = (
    title: string,
    inDays: number,
    subject: SubjectPlan['name'] | null,
    note: string,
  ): Exam => ({
    id: idOf(title),
    title,
    subjectId: subject && idOf(subject),
    subjectNameSnapshot: null,
    examDateLocal: addDays(today, inDays),
    note,
    createdAt: new Date(dayStartUtcMs(addDays(today, -60), tz)).toISOString(),
  });
  return [
    exam(
      'JEE Main',
      26,
      null,
      'Take the admit card and a photo ID. Last three days: formula sheets and past papers only, nothing new.',
    ),
    exam(
      'Chemistry unit test',
      9,
      'Chemistry',
      'Electrochemistry and Coordination Compounds. 40 marks, one hour.',
    ),
    exam(
      'Maths mock test',
      15,
      'Mathematics',
      'Full syllabus so far. Aim: attempt 22 of 25 questions.',
    ),
    exam(
      'Physics half-yearly',
      -18,
      'Physics',
      '61 of 70. Lost marks in Rotational Motion.',
    ),
  ];
}
