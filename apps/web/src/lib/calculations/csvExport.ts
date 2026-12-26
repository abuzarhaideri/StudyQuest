/**
 * CSV export of the study history (pure; Requirements 7.3, 7.4).
 *
 * Format: RFC 4180, comma separated, CRLF between records, one header row. One
 * table holds three kinds of records, told apart by `recordType`; columns that do
 * not apply to a record are empty.
 *
 * | Column          | Filled for             | Value                                            |
 * | --------------- | ---------------------- | ------------------------------------------------ |
 * | recordType      | all                    | session, daily_total or exam                     |
 * | date            | all                    | YYYY-MM-DD: local start day, day or exam date    |
 * | startUtc        | session                | ISO 8601 UTC start                               |
 * | endUtc          | session                | ISO 8601 UTC end (start + duration)              |
 * | timezone        | session, daily_total   | IANA timezone the local date refers to           |
 * | durationMinutes | session                | Recorded duration                                |
 * | totalMinutes    | daily_total            | Study time of the day, overlaps counted once     |
 * | qualifyingDay   | daily_total            | yes (360 minutes or more) or no                  |
 * | subject         | session, exam          | Subject name, kept after the subject was deleted |
 * | topic           | session                | Topic name, kept after the topic was deleted     |
 * | examTitle       | exam                   | Title                                            |
 * | note            | session, exam          | Free text                                        |
 * | source          | session                | manual or timer                                  |
 * | id              | session, exam          | Record id                                        |
 * | subjectId       | session, exam          | Empty without a subject or when it was deleted   |
 * | topicId         | session                | Empty without a topic or when it was deleted     |
 *
 * A session that crosses midnight is one session record dated on its start day,
 * and its minutes are split over two daily_total records.
 *
 * Formula protection: spreadsheets run cells that start with = + - or @. Text that
 * starts like that (also behind spaces or apostrophes), or with a tab or line
 * break, gets one leading apostrophe. To restore the original text, remove one
 * leading apostrophe from cells where what follows it starts like that.
 */
import { isQualifyingDay } from '@studyquest/shared';
import type { Exam, StudySession, Subject, Topic } from '../db/schema';
import { dailyTotals } from './dailyTotals';

export const CSV_COLUMNS = [
  'recordType',
  'date',
  'startUtc',
  'endUtc',
  'timezone',
  'durationMinutes',
  'totalMinutes',
  'qualifyingDay',
  'subject',
  'topic',
  'examTitle',
  'note',
  'source',
  'id',
  'subjectId',
  'topicId',
] as const;

type CsvRecord = Partial<Record<(typeof CSV_COLUMNS)[number], string | null>>;

// Includes the full-width variants, which some spreadsheets treat as operators.
const FORMULA_START = /^(?:[\s']*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|'*[\t\r\n])/;

export function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

export function escapeField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function toRow(record: CsvRecord): string {
  return CSV_COLUMNS.map((column) =>
    escapeField(neutralizeFormula(record[column] ?? '')),
  ).join(',');
}

export interface StudyData {
  sessions: readonly StudySession[];
  subjects: readonly Subject[];
  topics: readonly Topic[];
  exams: readonly Exam[];
}

/** The complete export: sessions, then daily totals, then exams, each by date. */
export function studyDataToCsv({ sessions, subjects, topics, exams }: StudyData): string {
  const subjectNames = new Map(subjects.map(({ id, name }) => [id, name]));
  const topicNames = new Map(topics.map(({ id, name }) => [id, name]));
  const nameOf = (
    names: Map<string, string>,
    id: string | null,
    snapshot: string | null,
  ) => (id !== null ? names.get(id) : undefined) ?? snapshot;

  const sessionRecords = [...sessions]
    .sort((a, b) => (a.startedAtUtc < b.startedAtUtc ? -1 : 1))
    .map((session): CsvRecord => ({
      recordType: 'session',
      date: session.dayLocal,
      startUtc: session.startedAtUtc,
      endUtc: new Date(
        Date.parse(session.startedAtUtc) + session.durationMin * 60_000,
      ).toISOString(),
      timezone: session.tz,
      durationMinutes: String(session.durationMin),
      subject: nameOf(subjectNames, session.subjectId, session.subjectNameSnapshot),
      topic: nameOf(topicNames, session.topicId, session.topicNameSnapshot),
      note: session.note,
      source: session.source,
      id: session.id,
      subjectId: session.subjectId,
      topicId: session.topicId,
    }));

  const totalRecords = dailyTotals(sessions).map((total): CsvRecord => ({
    recordType: 'daily_total',
    date: total.day,
    timezone: total.tz,
    totalMinutes: String(total.minutes),
    qualifyingDay: isQualifyingDay(total.minutes) ? 'yes' : 'no',
  }));

  const examRecords = [...exams]
    .sort((a, b) => (a.examDateLocal < b.examDateLocal ? -1 : 1))
    .map((exam): CsvRecord => ({
      recordType: 'exam',
      date: exam.examDateLocal,
      subject: nameOf(subjectNames, exam.subjectId, exam.subjectNameSnapshot),
      examTitle: exam.title,
      note: exam.note,
      id: exam.id,
      subjectId: exam.subjectId,
    }));

  return [
    CSV_COLUMNS.join(','),
    ...[...sessionRecords, ...totalRecords, ...examRecords].map(toRow),
  ].join('\r\n');
}
