import { describe, expect, it } from 'vitest';
import {
  CSV_COLUMNS,
  escapeField,
  neutralizeFormula,
  studyDataToCsv,
  type StudyData,
} from '../../../apps/web/src/lib/calculations/csvExport';
import type { Exam } from '../../../apps/web/src/lib/db/schema';
import { parseCsv, readRecords, restoreText } from '../helpers/csv';
import { makeSession } from '../helpers/history';

const createdAt = '2024-01-01T00:00:00.000Z';
const maths = { id: 'm', name: 'Maths', color: null, createdAt };
const algebra = {
  id: 'a',
  subjectId: 'm',
  name: 'Algebra',
  note: null,
  checkpoints: { earlyBird: false, intermediate: false, revisionDone: false, pro: false },
  createdAt,
};
const exam: Exam = {
  id: 'exam-1',
  title: 'Final',
  subjectId: 'm',
  subjectNameSnapshot: null,
  examDateLocal: '2030-01-15',
  note: 'Room 4',
  createdAt,
};
const data = (parts: Partial<StudyData>): StudyData => ({
  sessions: [],
  subjects: [],
  topics: [],
  exams: [],
  ...parts,
});

describe('escapeField', () => {
  it.each([
    ['', ''],
    ['hello', 'hello'],
    ['a,b', '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ['line1\nline2', '"line1\nline2"'],
    ['line1\rline2', '"line1\rline2"'],
  ])('%j becomes %j', (value, escaped) => expect(escapeField(value)).toBe(escaped));
});

describe('neutralizeFormula', () => {
  it.each([
    '=1+1',
    '+1',
    '-1',
    '@SUM(A1)',
    '\t=1',
    '\r=1',
    '\n=1',
    ' =1',
    '＝1',
    "'=1",
    "' @x",
  ])('protects %j reversibly', (text) => {
    const safe = neutralizeFormula(text);
    expect(safe).toBe(`'${text}`);
    expect(restoreText(safe)).toBe(text);
  });

  it.each(['', 'Maths', 'a=b', "'quoted'", "it's", '2024-01-01', "''"])(
    'leaves %j alone',
    (text) => {
      expect(neutralizeFormula(text)).toBe(text);
      expect(restoreText(text)).toBe(text);
    },
  );
});

describe('studyDataToCsv (7.4)', () => {
  it('is only the documented header without data', () => {
    expect(parseCsv(studyDataToCsv(data({})))).toEqual([[...CSV_COLUMNS]]);
  });

  it('contains sessions, daily totals with qualifying flag, and exams', () => {
    const records = readRecords(
      studyDataToCsv(
        data({
          sessions: [
            makeSession({
              id: 's1',
              startedAtUtc: '2024-05-01T18:30:00.000Z',
              durationMin: 390,
              subjectId: 'm',
              topicId: 'a',
              note: 'Chapter 3, page 7\nand 8',
            }),
          ],
          subjects: [maths],
          topics: [algebra],
          exams: [exam],
        }),
      ),
    );
    const filled = records.map((record) =>
      Object.fromEntries(Object.entries(record).filter(([, value]) => value !== '')),
    );
    expect(filled).toEqual([
      {
        recordType: 'session',
        date: '2024-05-01',
        startUtc: '2024-05-01T18:30:00.000Z',
        endUtc: '2024-05-02T01:00:00.000Z',
        timezone: 'UTC',
        durationMinutes: '390',
        subject: 'Maths',
        topic: 'Algebra',
        note: 'Chapter 3, page 7\nand 8',
        source: 'manual',
        id: 's1',
        subjectId: 'm',
        topicId: 'a',
      },
      {
        recordType: 'daily_total',
        date: '2024-05-01',
        timezone: 'UTC',
        totalMinutes: '330',
        qualifyingDay: 'no',
      },
      {
        recordType: 'daily_total',
        date: '2024-05-02',
        timezone: 'UTC',
        totalMinutes: '60',
        qualifyingDay: 'no',
      },
      {
        recordType: 'exam',
        date: '2030-01-15',
        subject: 'Maths',
        examTitle: 'Final',
        note: 'Room 4',
        id: 'exam-1',
        subjectId: 'm',
      },
    ]);
  });

  it('marks 360 minutes as qualifying', () => {
    const csv = studyDataToCsv(data({ sessions: [makeSession({ durationMin: 360 })] }));
    const total = readRecords(csv).find((r) => r.recordType === 'daily_total');
    expect(total?.qualifyingDay).toBe('yes');
  });

  it('uses the stored names after a subject or topic was deleted', () => {
    const csv = studyDataToCsv(
      data({
        sessions: [
          makeSession({
            subjectNameSnapshot: 'Old subject',
            topicNameSnapshot: 'Old topic',
          }),
        ],
        exams: [{ ...exam, subjectId: null, subjectNameSnapshot: 'Old subject' }],
      }),
    );
    const [session, , examRecord] = readRecords(csv);
    expect(session).toMatchObject({
      subject: 'Old subject',
      topic: 'Old topic',
      subjectId: '',
    });
    expect(examRecord).toMatchObject({ subject: 'Old subject', subjectId: '' });
  });

  it('never writes a cell that a spreadsheet would run as a formula', () => {
    const csv = studyDataToCsv(
      data({
        sessions: [
          makeSession({ note: '=HYPERLINK("http://x")', topicNameSnapshot: '@x' }),
        ],
        exams: [{ ...exam, title: '+cmd', note: '-1' }],
      }),
    );
    expect(
      parseCsv(csv)
        .flat()
        .filter((cell) => /^[=+\-@\t\r\n]/.test(cell)),
    ).toEqual([]);
  });

  it('orders records by date', () => {
    const csv = studyDataToCsv(
      data({
        sessions: [
          makeSession({ startedAtUtc: '2024-05-03T09:00:00.000Z' }),
          makeSession({ startedAtUtc: '2024-05-01T09:00:00.000Z' }),
        ],
      }),
    );
    expect(readRecords(csv).map(({ date }) => date)).toEqual([
      '2024-05-01',
      '2024-05-03',
      '2024-05-01',
      '2024-05-03',
    ]);
  });
});
