/**
 * Local-persistence integration suite (task 2.6; Requirements 3.6,
 * 15.5, 16.2, plus per-repository criteria for tasks 2.3–2.5).
 *
 * Covers create/update/delete cycles for every repository, the
 * subject/topic deletion policy with name snapshots, overlap
 * rejection, atomic writes, and surfaced (not swallowed) error paths.
 *
 * Validates: Requirements 3.1, 3.3–3.6, 3.8, 4.1–4.3, 4.9, 4.10,
 * 6.1–6.3, 8.6, 11.1, 11.3, 15.4, 15.5.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudyQuestDatabase } from '../../apps/web/src/lib/db/db';
import { localDayOf, runtimeTimezone } from '../../apps/web/src/lib/db/dayKey';
import {
  DuplicateNameError,
  RepositoryError,
  SessionOverlapError,
} from '../../apps/web/src/lib/db/errors';
import {
  addExam,
  addSession,
  addSubject,
  addTopic,
  checkpointRatios,
  clearTimerState,
  deleteSubjectWithSnapshots,
  deleteTopicWithSnapshots,
  findConflicts,
  getPreferences,
  getTimerState,
  listTopicsBySubject,
  pastExams,
  patchTimerState,
  removeExam,
  removeSession,
  saveTimerState,
  sessionsByDay,
  sessionsByRange,
  toggleCheckpoint,
  updateExam,
  updatePreferences,
  updateSession,
  updateSubject,
  updateTopic,
  upcomingExams,
} from '../../apps/web/src/lib/db/index';
import { createTestDb } from './helpers/testDb';

let db: StudyQuestDatabase;

beforeEach(() => {
  db = createTestDb();
});

afterEach(async () => {
  await db.delete();
});

async function seedSubjectWithTopic(): Promise<{
  subjectId: string;
  topicId: string;
}> {
  const subject = await addSubject(db, { name: 'Mathematics', color: '#3b82f6' });
  const topic = await addTopic(db, { subjectId: subject.id, name: 'Calculus' });
  return { subjectId: subject.id, topicId: topic.id };
}

describe('SessionRepo (2.3)', () => {
  it('derives and stores immutable tz and dayLocal at insert (3.3)', async () => {
    const { subjectId, topicId } = await seedSubjectWithTopic();
    const tz = 'Asia/Karachi'; // UTC+5, no DST
    const session = await addSession(db, {
      startedAtUtc: '2024-01-15T20:30:00Z', // 01:30 next day in Karachi
      durationMin: 60,
      subjectId,
      topicId,
      tz,
      source: 'manual',
    });
    expect(session.dayLocal).toBe('2024-01-16');
    expect(session.tz).toBe('Asia/Karachi');
    const stored = await db.sessions.get(session.id);
    expect(stored?.dayLocal).toBe('2024-01-16');

    // A start in UTC on a late-evening UTC day maps to the same UTC day.
    const utcSession = await addSession(db, {
      startedAtUtc: '2024-01-15T23:00:00Z',
      durationMin: 30,
      tz: 'UTC',
      source: 'manual',
    });
    expect(utcSession.dayLocal).toBe('2024-01-15');
  });

  it('defaults tz to the runtime timezone', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-01-15T10:00:00Z',
      durationMin: 30,
      source: 'timer',
    });
    expect(session.tz).toBe(runtimeTimezone());
    expect(session.dayLocal).toBe(localDayOf('2024-01-15T10:00:00Z', runtimeTimezone()));
  });

  it('rejects non-positive durations and invalid timestamps (3.1)', async () => {
    await expect(
      addSession(db, {
        startedAtUtc: '2024-01-15T10:00:00Z',
        durationMin: 0,
        source: 'manual',
      }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      addSession(db, { startedAtUtc: 'not-a-date', durationMin: 30, source: 'manual' }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      addSession(db, {
        startedAtUtc: '2024-01-15T10:00:00Z',
        durationMin: -5,
        source: 'manual',
      }),
    ).rejects.toThrow(RepositoryError);
  });

  it('rejects unknown subject/topic references atomically (3.6)', async () => {
    await expect(
      addSession(db, {
        startedAtUtc: '2024-01-15T10:00:00Z',
        durationMin: 30,
        subjectId: 'does-not-exist',
        source: 'manual',
      }),
    ).rejects.toThrow(RepositoryError);
    // Nothing was partially written.
    expect(await db.sessions.count()).toBe(0);
  });

  it('rejects overlapping intervals and identifies the conflict (3.8)', async () => {
    const first = await addSession(db, {
      startedAtUtc: '2024-01-15T10:00:00Z',
      durationMin: 60,
      source: 'manual',
    });
    const overlapping = addSession(db, {
      startedAtUtc: '2024-01-15T10:30:00Z',
      durationMin: 30,
      source: 'manual',
    });
    await expect(overlapping).rejects.toBeInstanceOf(SessionOverlapError);
    const error = (await overlapping.catch(
      (e: SessionOverlapError) => e,
    )) as SessionOverlapError;
    expect(error.conflictingSessionId).toBe(first.id);

    // Touching intervals are NOT overlaps.
    await expect(
      addSession(db, {
        startedAtUtc: '2024-01-15T11:00:00Z',
        durationMin: 30,
        source: 'manual',
      }),
    ).resolves.toBeTruthy();

    expect(await db.sessions.count()).toBe(2);
  });

  it('findConflicts returns only genuinely overlapping sessions', async () => {
    await addSession(db, {
      startedAtUtc: '2024-01-15T09:00:00Z',
      durationMin: 60,
      source: 'manual',
    });
    await addSession(db, {
      startedAtUtc: '2024-01-15T14:00:00Z',
      durationMin: 60,
      source: 'manual',
    });
    const conflicts = await findConflicts(db, '2024-01-15T14:30:00Z', 30);
    expect(conflicts.map((c) => c.startedAtUtc)).toEqual(['2024-01-15T14:00:00.000Z']);
    const none = await findConflicts(db, '2024-01-16T09:00:00Z', 30);
    expect(none).toHaveLength(0);
  });

  it('updates duration, re-derives dayLocal only when start moves, and re-checks overlap', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-01-15T20:30:00Z',
      durationMin: 60,
      tz: 'Asia/Karachi',
      source: 'manual',
    });
    const updated = await updateSession(db, session.id, { durationMin: 90 });
    expect(updated.durationMin).toBe(90);
    expect(updated.dayLocal).toBe('2024-01-16'); // untouched by duration edit

    const moved = await updateSession(db, session.id, {
      startedAtUtc: '2024-01-15T05:00:00Z',
    });
    expect(moved.dayLocal).toBe('2024-01-15'); // deliberate edit re-derives

    // Editing into another session's interval is rejected.
    const other = await addSession(db, {
      startedAtUtc: '2024-01-15T07:00:00Z',
      durationMin: 60,
      tz: 'UTC',
      source: 'manual',
    });
    await expect(
      updateSession(db, other.id, { startedAtUtc: '2024-01-15T05:30:00Z' }),
    ).rejects.toBeInstanceOf(SessionOverlapError);
  });

  it('removes sessions and reports missing ids', async () => {
    const session = await addSession(db, {
      startedAtUtc: '2024-01-15T10:00:00Z',
      durationMin: 30,
      source: 'manual',
    });
    await removeSession(db, session.id);
    expect(await db.sessions.count()).toBe(0);
    await expect(removeSession(db, session.id)).rejects.toThrow(RepositoryError);
  });

  it('byDay and byRange filter correctly, including by subject', async () => {
    const { subjectId } = await seedSubjectWithTopic();
    const other = await addSubject(db, { name: 'Physics' });
    await addSession(db, {
      startedAtUtc: '2024-03-01T10:00:00Z',
      durationMin: 30,
      subjectId,
      source: 'manual',
    });
    await addSession(db, {
      startedAtUtc: '2024-03-02T10:00:00Z',
      durationMin: 30,
      subjectId,
      source: 'manual',
    });
    await addSession(db, {
      startedAtUtc: '2024-03-03T10:00:00Z',
      durationMin: 30,
      subjectId: other.id,
      source: 'manual',
    });
    await addSession(db, {
      startedAtUtc: '2024-03-03T12:00:00Z',
      durationMin: 30,
      source: 'manual',
    });

    expect((await sessionsByDay(db, '2024-03-02')).length).toBe(1);
    const range = await sessionsByRange(db, {
      fromDay: '2024-03-02',
      toDay: '2024-03-03',
    });
    expect(range.length).toBe(3);
    const mathOnly = await sessionsByRange(db, { subjectId });
    expect(mathOnly.length).toBe(2);
    expect(mathOnly.every((s) => s.subjectId === subjectId)).toBe(true);
    await expect(
      sessionsByRange(db, { fromDay: '2024-03-05', toDay: '2024-03-01' }),
    ).rejects.toThrow(RepositoryError);
  });
});

describe('SubjectRepo / TopicRepo (2.4)', () => {
  it('creates subjects with optional color and rejects duplicates/empty names (4.1, 4.2)', async () => {
    const subject = await addSubject(db, { name: 'Mathematics', color: '#ff0000' });
    expect(subject.color).toBe('#ff0000');
    await expect(addSubject(db, { name: 'Mathematics' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
    await expect(addSubject(db, { name: '  ' })).rejects.toThrow(RepositoryError);
    await expect(addSubject(db, { name: 'X', color: 'red' })).rejects.toThrow(
      RepositoryError,
    );
  });

  it('creates topics unique per subject, with independent checkpoints (4.4, 4.5)', async () => {
    const { subjectId } = await seedSubjectWithTopic();
    const other = await addSubject(db, { name: 'Physics' });
    await expect(addTopic(db, { subjectId, name: 'Calculus' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
    await expect(addTopic(db, { subjectId, name: 'Calculus' })).rejects.toThrow(
      RepositoryError,
    );
    // Same name is fine in a different subject.
    await expect(
      addTopic(db, { subjectId: other.id, name: 'Calculus' }),
    ).resolves.toBeTruthy();
    await expect(
      addTopic(db, { subjectId: 'missing', name: 'Anything' }),
    ).rejects.toThrow(RepositoryError);

    const topic = await addTopic(db, {
      subjectId,
      name: 'Integrals',
      note: '  focus on  ',
    });
    expect(topic.note).toBe('focus on');
    expect(topic.checkpoints).toEqual({
      earlyBird: false,
      intermediate: false,
      revisionDone: false,
      pro: false,
    });

    const toggled = await toggleCheckpoint(db, topic.id, 'earlyBird');
    expect(toggled.checkpoints.earlyBird).toBe(true);
    expect(toggled.checkpoints.intermediate).toBe(false);
    const toggled2 = await toggleCheckpoint(db, topic.id, 'intermediate');
    expect(toggled2.checkpoints.earlyBird).toBe(true);
    expect(toggled2.checkpoints.intermediate).toBe(true);
  });

  it('checkpoint ratios reflect completion (4.8)', async () => {
    const { subjectId } = await seedSubjectWithTopic();
    const t2 = await addTopic(db, { subjectId, name: 'Algebra' });
    await toggleCheckpoint(db, t2.id, 'earlyBird');
    const ratios = await checkpointRatios(db, subjectId);
    expect(ratios.perCheckpoint.earlyBird).toBe(0.5);
    expect(ratios.perCheckpoint.pro).toBe(0);
    expect(ratios.overall).toBeCloseTo(0.125);
  });

  it('lists topics in creation order and reports zero progress without topics (4.8)', async () => {
    const subject = await addSubject(db, { name: 'Empty' });
    expect(await checkpointRatios(db, subject.id)).toEqual({
      perCheckpoint: { earlyBird: 0, intermediate: 0, revisionDone: 0, pro: 0 },
      overall: 0,
    });
    for (let i = 0; i < 8; i++) {
      const topic = await addTopic(db, { subjectId: subject.id, name: `T${i}` });
      await db.topics.update(topic.id, { createdAt: `2024-01-0${i + 1}T00:00:00.000Z` });
    }
    expect((await listTopicsBySubject(db, subject.id)).map((t) => t.name)).toEqual([
      'T0',
      'T1',
      'T2',
      'T3',
      'T4',
      'T5',
      'T6',
      'T7',
    ]);
  });

  it('deleting a subject preserves sessions with snapshots and nulls refs (4.3, 4.10)', async () => {
    const { subjectId, topicId } = await seedSubjectWithTopic();
    const survivor = await addSubject(db, { name: 'Physics' });
    const math = await addSubject(db, { name: 'Biology' });
    await expect(math).toBeTruthy();
    const exam = await addExam(db, {
      title: 'Final',
      subjectId,
      examDateLocal: '2099-06-01',
    });
    await saveTimerState(db, {
      presetMin: 30,
      startedAtUtc: '2024-01-01T09:00:00Z',
      targetEndUtc: '2024-01-01T09:30:00Z',
      subjectId,
      topicId,
    });

    const s1 = await addSession(db, {
      startedAtUtc: '2024-01-10T09:00:00Z',
      durationMin: 60,
      subjectId,
      topicId,
      source: 'manual',
    });
    const s2 = await addSession(db, {
      startedAtUtc: '2024-01-11T09:00:00Z',
      durationMin: 60,
      subjectId,
      source: 'manual',
    });
    const s3 = await addSession(db, {
      startedAtUtc: '2024-01-12T09:00:00Z',
      durationMin: 60,
      subjectId: survivor.id,
      source: 'manual',
    });

    const result = await deleteSubjectWithSnapshots(db, subjectId);
    expect(result.sessions).toBe(2);
    expect(result.topics).toBe(1);

    // Subject and topics deleted.
    expect(await db.subjects.get(subjectId)).toBeUndefined();
    expect(await db.topics.get(topicId)).toBeUndefined();

    // Sessions preserved with snapshots, refs nulled.
    const detached1 = await db.sessions.get(s1.id);
    expect(detached1).toMatchObject({
      subjectId: null,
      topicId: null,
      subjectNameSnapshot: 'Mathematics',
      topicNameSnapshot: 'Calculus',
      durationMin: 60,
    });
    const detached2 = await db.sessions.get(s2.id);
    expect(detached2).toMatchObject({
      subjectId: null,
      topicId: null,
      subjectNameSnapshot: 'Mathematics',
      topicNameSnapshot: null,
    });

    // Unrelated subject's session untouched.
    const kept = await db.sessions.get(s3.id);
    expect(kept?.subjectId).toBe(survivor.id);
    expect(kept?.subjectNameSnapshot).toBeNull();

    // Exam detached with snapshot.
    const detachedExam = await db.exams.get(exam.id);
    expect(detachedExam?.subjectId).toBeNull();
    expect(detachedExam?.subjectNameSnapshot).toBe('Mathematics');

    // Timer detached.
    const timer = await getTimerState(db);
    expect(timer?.subjectId).toBeNull();
    expect(timer?.topicId).toBeNull();

    // Statistics inputs remain computable (4.10).
    expect(await db.sessions.count()).toBe(3);
  });

  it('deleting a single topic preserves the subject and siblings (4.9)', async () => {
    const { subjectId, topicId } = await seedSubjectWithTopic();
    const sibling = await addTopic(db, { subjectId, name: 'Algebra' });
    const session = await addSession(db, {
      startedAtUtc: '2024-02-01T09:00:00Z',
      durationMin: 45,
      subjectId,
      topicId,
      source: 'manual',
    });

    const detachedCount = await deleteTopicWithSnapshots(db, topicId);
    expect(detachedCount).toBe(1);

    expect(await db.topics.get(topicId)).toBeUndefined();
    expect(await db.topics.get(sibling.id)).toBeTruthy();
    expect(await db.subjects.get(subjectId)).toBeTruthy();

    const detached = await db.sessions.get(session.id);
    expect(detached).toMatchObject({
      subjectId,
      topicId: null,
      topicNameSnapshot: 'Calculus',
    });
  });

  it('topic note edits persist locally (4.7)', async () => {
    const { subjectId } = await seedSubjectWithTopic();
    const topic = await addTopic(db, { subjectId, name: 'Logic' });
    const updated = await updateTopic(db, topic.id, { note: 'review truth tables' });
    expect(updated.note).toBe('review truth tables');
    const stored = await db.topics.get(topic.id);
    expect(stored?.note).toBe('review truth tables');
  });

  it('renames subjects and rejects renaming into a duplicate (4.1)', async () => {
    const first = await addSubject(db, { name: 'Alpha' });
    await addSubject(db, { name: 'Beta' });
    const renamed = await updateSubject(db, first.id, {
      name: 'Alpha Prime',
      color: null,
    });
    expect(renamed.name).toBe('Alpha Prime');
    expect(renamed.color).toBeNull();
    await expect(updateSubject(db, first.id, { name: 'Beta' })).rejects.toBeInstanceOf(
      DuplicateNameError,
    );
    await expect(updateSubject(db, first.id, { name: ' ' })).rejects.toThrow(
      RepositoryError,
    );
  });
});

describe('ExamRepo (2.5, part 1)', () => {
  it('validates title, real future dates, and rejects past/invalid dates (6.1, 6.2)', async () => {
    await expect(
      addExam(db, { title: '  ', examDateLocal: '2099-01-01' }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      addExam(db, { title: 'Bad', examDateLocal: '2020-02-30' }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      addExam(db, { title: 'Bad', examDateLocal: '1999-01-01' }),
    ).rejects.toThrow(RepositoryError);
    const future = new Date();
    future.setUTCFullYear(future.getUTCFullYear() + 1);
    const exam = await addExam(db, {
      title: 'Midterm',
      examDateLocal: future.toISOString().slice(0, 10),
      note: 'chapters 1-4',
    });
    expect(exam.note).toBe('chapters 1-4');
    expect(exam.subjectId).toBeNull();
  });

  it('supports update and remove, and splits upcoming vs past (6.3, 6.4)', async () => {
    const soon = localDayOf(
      new Date(Date.now() + 30 * 86_400_000).toISOString(),
      runtimeTimezone(),
    );
    const yesterday = localDayOf(
      new Date(Date.now() - 48 * 86_400_000).toISOString(),
      runtimeTimezone(),
    );

    const exam = await addExam(db, { title: 'Midterm', examDateLocal: soon });
    // A past exam cannot be CREATED, but a stored exam reaching its
    // date moves to the "past" bucket (6.4), so seed one directly.
    await db.exams.add({
      id: 'old-exam',
      title: 'Old Quiz',
      subjectId: null,
      subjectNameSnapshot: null,
      examDateLocal: yesterday,
      note: null,
      createdAt: new Date().toISOString(),
    });

    const updated = await updateExam(db, exam.id, { title: 'Midterm II' });
    expect(updated.title).toBe('Midterm II');

    const upcoming = await upcomingExams(db);
    expect(upcoming.map((e) => e.id)).toEqual([exam.id]);
    const gone = await pastExams(db);
    expect(gone.map((e) => e.id)).toEqual(['old-exam']);

    await removeExam(db, exam.id);
    expect(await db.exams.get(exam.id)).toBeUndefined();
    await expect(removeExam(db, exam.id)).rejects.toThrow(RepositoryError);
  });
});

describe('ExamRepo edits and day boundary', () => {
  async function storePastExam(): Promise<string> {
    await db.exams.add({
      id: 'past',
      title: 'Old Quiz',
      subjectId: null,
      subjectNameSnapshot: 'History',
      examDateLocal: '2024-02-01',
      note: null,
      createdAt: '2024-01-01T00:00:00.000Z',
    });
    return 'past';
  }

  it('edits a past exam without demanding a future date (6.3)', async () => {
    const id = await storePastExam();
    const updated = await updateExam(db, id, {
      title: 'Quiz 1',
      note: 'passed',
      examDateLocal: '2024-02-01',
    });
    expect(updated).toMatchObject({
      title: 'Quiz 1',
      note: 'passed',
      examDateLocal: '2024-02-01',
      subjectNameSnapshot: 'History',
    });
    await expect(updateExam(db, id, { examDateLocal: '2024-02-02' })).rejects.toThrow(
      /future/,
    );
  });

  it('validates the subject and clears a snapshot once a live subject is linked', async () => {
    const id = await storePastExam();
    await expect(
      addExam(db, { title: 'X', examDateLocal: '2099-01-01', subjectId: 'gone' }),
    ).rejects.toThrow(/subject no longer exists/);
    await expect(updateExam(db, id, { subjectId: 'gone' })).rejects.toThrow(
      /subject no longer exists/,
    );
    const subject = await addSubject(db, { name: 'Maths' });
    expect(await updateExam(db, id, { subjectId: subject.id })).toMatchObject({
      subjectId: subject.id,
      subjectNameSnapshot: null,
    });
    expect(await updateExam(db, id, { subjectId: null })).toMatchObject({
      subjectId: null,
      subjectNameSnapshot: null,
    });
  });

  it('moves an exam to past on its own day, not the day before or after (6.4)', async () => {
    await addExam(db, { title: 'Final', examDateLocal: '2099-06-10' });
    const split = async (today: string) => [
      (await upcomingExams(db, today)).length,
      (await pastExams(db, today)).length,
    ];
    expect(await split('2099-06-09')).toEqual([1, 0]);
    expect(await split('2099-06-10')).toEqual([0, 1]);
    expect(await split('2099-06-11')).toEqual([0, 1]);
  });
});

describe('PreferencesRepo (2.5, part 2)', () => {
  it('returns and persists defaults (11.1)', async () => {
    const prefs = await getPreferences(db);
    expect(prefs).toMatchObject({ theme: 'system', defaultTimerMin: 30 });
    const again = await getPreferences(db);
    expect(again.theme).toBe('system');
  });

  it('updates with validation (11.3)', async () => {
    const updated = await updatePreferences(db, { theme: 'dark', defaultTimerMin: 90 });
    expect(updated.theme).toBe('dark');
    expect(updated.defaultTimerMin).toBe(90);
    await expect(
      updatePreferences(db, {
        theme: 'neon' as unknown as Parameters<typeof updatePreferences>[1]['theme'],
      }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      updatePreferences(db, {
        defaultTimerMin: 15 as unknown as Parameters<
          typeof updatePreferences
        >[1]['defaultTimerMin'],
      }),
    ).rejects.toThrow(RepositoryError);
    await expect(
      updatePreferences(db, { timezoneOverride: 'Mars/Olympus' }),
    ).rejects.toThrow(RepositoryError);
  });
});

describe('TimerStateRepo (2.5, part 3)', () => {
  it('saves, patches, and clears the singleton (5.1)', async () => {
    expect(await getTimerState(db)).toBeNull();
    const state = await saveTimerState(db, {
      presetMin: 45,
      startedAtUtc: '2024-01-01T09:00:00Z',
      targetEndUtc: '2024-01-01T09:45:00Z',
    });
    expect(state.presetMin).toBe(45);

    const paused = await patchTimerState(db, {
      pausedAtUtc: '2024-01-01T09:10:00Z',
    });
    expect(paused.pausedAtUtc).toBe('2024-01-01T09:10:00.000Z');
    const resumed = await patchTimerState(db, {
      pausedAtUtc: null,
      targetEndUtc: '2024-01-01T09:55:00Z',
    });
    expect(resumed.pausedAtUtc).toBeNull();
    expect(resumed.targetEndUtc).toBe('2024-01-01T09:55:00.000Z');

    await clearTimerState(db);
    expect(await getTimerState(db)).toBeNull();
  });

  it('discards structurally corrupt records instead of trusting them (15.6)', async () => {
    await saveTimerState(db, {
      presetMin: 30,
      startedAtUtc: '2024-01-01T09:00:00Z',
      targetEndUtc: '2024-01-01T09:30:00Z',
    });
    // Simulate on-disk corruption.
    await db.timerState.put({
      id: 'active',
      presetMin: 33, // invalid preset
      startedAtUtc: 'garbage',
      pausedAtUtc: 'also-garbage',
      targetEndUtc: 'nope',
      subjectId: 42,
      topicId: {},
      completedSessionId: 7,
      updatedAt: '???',
    } as unknown as Parameters<typeof db.timerState.put>[0]);
    expect(await getTimerState(db)).toBeNull();
    expect(await db.timerState.get('active')).toBeUndefined();
  });
});

describe('Error paths surface, never swallow (15.5, 3.6)', () => {
  it('propagates storage failures to the caller', async () => {
    const quotaError = new DOMException('Quota exceeded', 'QuotaExceededError');
    const putSpy = vi.spyOn(db.sessions, 'add').mockRejectedValueOnce(quotaError);
    const failed = addSession(db, {
      startedAtUtc: '2024-01-15T10:00:00Z',
      durationMin: 30,
      source: 'manual',
    });
    // The storage failure propagates (possibly wrapped by Dexie) —
    // it is never swallowed into a success or a silent no-op.
    await expect(failed).rejects.toThrow(/quota exceeded/i);
    const caught = (await failed.catch((e: Error) => e)) as Error;
    expect(caught.name).toMatch(/QuotaExceeded|DexieError|Error/);
    expect(caught.message).not.toContain('undefined');
    putSpy.mockRestore();
    expect(await db.sessions.count()).toBe(0);
  });

  it('rolls back the whole transaction when any write fails mid-flight (3.6)', async () => {
    const { subjectId, topicId } = await seedSubjectWithTopic();
    // First write (session add) succeeds; force the snapshot pass on a
    // later write to fail, then verify nothing was persisted.
    const failingPut = vi
      .spyOn(db.sessions, 'put')
      .mockRejectedValueOnce(new Error('disk corruption'));
    await expect(
      addSession(db, {
        startedAtUtc: '2024-01-15T10:00:00Z',
        durationMin: 30,
        subjectId,
        topicId,
        source: 'manual',
      }),
    ).resolves.toBeTruthy(); // add path does not call put
    await expect(updateSession(db, 'nonexistent', { durationMin: 50 })).rejects.toThrow(
      RepositoryError,
    );
    failingPut.mockRestore();

    // Force failure inside a transactional multi-write (topic delete).
    const session = await addSession(db, {
      startedAtUtc: '2024-01-15T12:00:00Z',
      durationMin: 30,
      subjectId,
      topicId,
      source: 'manual',
    });
    const failing = vi
      .spyOn(db.sessions, 'put')
      .mockRejectedValueOnce(new Error('write failed'));
    await expect(deleteTopicWithSnapshots(db, topicId)).rejects.toThrow('write failed');
    failing.mockRestore();

    // Topic still exists, session still references it — atomic rollback.
    expect(await db.topics.get(topicId)).toBeTruthy();
    const unchanged = await db.sessions.get(session.id);
    expect(unchanged?.topicId).toBe(topicId);
    expect(unchanged?.topicNameSnapshot).toBeNull();
  });
});
