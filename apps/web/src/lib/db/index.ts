/**
 * Local database layer barrel (structure steering §4).
 * Components import repositories from here — never Dexie directly.
 */

export { getDb, openDatabase, StudyQuestDatabase, DB_NAME, SCHEMA_V1 } from './db';
export {
  DEFAULT_PREFERENCES,
  EMPTY_CHECKPOINTS,
  CHECKPOINT_KEYS,
} from './schema';
export type {
  CheckpointKey,
  Checkpoints,
  Exam,
  Preferences,
  SessionSource,
  StudySession,
  Subject,
  SyncQueueRecord,
  SyncStatus,
  TimerState,
  Topic,
} from './schema';
export type {
  SessionInput,
  SessionPatch,
  SessionQuery,
} from './sessions';
export {
  addSession,
  findConflicts,
  getSession,
  removeSession,
  sessionsByDay,
  sessionsByRange,
  updateSession,
} from './sessions';
export {
  addSubject,
  deleteSubjectWithSnapshots,
  getSubject,
  listSubjects,
  updateSubject,
} from './subjects';
export type { SubjectInput, SubjectPatch } from './subjects';
export {
  addTopic,
  checkpointRatios,
  deleteTopicWithSnapshots,
  getTopic,
  listTopicsBySubject,
  toggleCheckpoint,
  updateTopic,
} from './topics';
export type { TopicInput, TopicPatch } from './topics';
export {
  addExam,
  listExams,
  pastExams,
  removeExam,
  updateExam,
  upcomingExams,
} from './exams';
export type { ExamInput, ExamPatch } from './exams';
export { getPreferences, updatePreferences } from './preferences';
export type { PreferencesPatch } from './preferences';
export {
  clearTimerState,
  getTimerState,
  patchTimerState,
  saveTimerState,
} from './timerState';
export type { TimerStartInput } from './timerState';
export {
  clearSynced,
  enqueueDailySummary,
  listAll,
  listPending,
  markSynced,
  recordAttempt,
  removeEntry,
} from './syncQueue';
export type { SyncQueueInput } from './syncQueue';
export { seedDatabase } from './seed';
export type { SeedOptions, SeedResult } from './seed';
export {
  isValidDayKey,
  localDayOf,
  runtimeTimezone,
  todayLocal,
} from './dayKey';
export { TimezoneValidationError } from './dayKey';
export { DuplicateNameError, RepositoryError, SessionOverlapError } from './errors';
