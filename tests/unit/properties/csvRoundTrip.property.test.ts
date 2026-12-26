/** Property 13: everything in the export can be read back unchanged (7.3, 7.4). */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { studyDataToCsv } from '../../../apps/web/src/lib/calculations/csvExport';
import { dailyTotals } from '../../../apps/web/src/lib/calculations/dailyTotals';
import type { Exam, StudySession } from '../../../apps/web/src/lib/db/schema';
import { parseCsv, readRecords } from '../helpers/csv';
import { localDate } from '../helpers/history';

const text = fc.oneof(
  fc.string({ unit: 'grapheme', minLength: 1, maxLength: 30 }),
  fc
    .array(
      fc.constantFrom('=', '+', '-', '@', "'", '"', ',', '\r', '\n', '\t', ' ', 'x'),
      {
        minLength: 1,
        maxLength: 8,
      },
    )
    .map((parts) => parts.join('')),
);
const maybe = <T>(arbitrary: fc.Arbitrary<T>) => fc.option(arbitrary, { nil: null });
const createdAt = '2024-01-01T00:00:00.000Z';

const subjects = fc.uniqueArray(
  fc.record({
    id: fc.uuid(),
    name: text,
    color: fc.constant(null),
    createdAt: fc.constant(createdAt),
  }),
  { selector: ({ id }) => id, minLength: 1, maxLength: 4 },
);

const session = (subjectIds: string[], topicIds: string[]): fc.Arbitrary<StudySession> =>
  fc
    .record({
      id: fc.uuid(),
      startMs: fc.integer({
        min: Date.parse('2024-03-01T00:00:00Z'),
        max: Date.parse('2024-04-05T00:00:00Z'),
      }),
      durationMin: fc.oneof(
        fc.integer({ min: 1, max: 700 }),
        fc.constantFrom(0.5, 45.25),
      ),
      subjectId: maybe(fc.constantFrom(...subjectIds)),
      topicId: maybe(fc.constantFrom(...topicIds)),
      subjectNameSnapshot: maybe(text),
      topicNameSnapshot: maybe(text),
      note: fc.option(maybe(text), { nil: undefined }),
      tz: fc.constantFrom('UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo'),
      source: fc.constantFrom<'manual' | 'timer'>('manual', 'timer'),
    })
    .map(({ startMs, ...rest }) => ({
      ...rest,
      startedAtUtc: new Date(startMs).toISOString(),
      dayLocal: localDate(startMs, rest.tz),
      createdAt,
    }));

const exam = (subjectIds: string[]): fc.Arbitrary<Exam> =>
  fc.record({
    id: fc.uuid(),
    title: text,
    subjectId: maybe(fc.constantFrom(...subjectIds)),
    subjectNameSnapshot: maybe(text),
    examDateLocal: fc
      .integer({ min: 0, max: 700 })
      .map((d) => new Date(Date.UTC(2025, 0, 1 + d)).toISOString().slice(0, 10)),
    note: maybe(text),
    createdAt: fc.constant(createdAt),
  });

const studyData = subjects.chain((subjectList) => {
  const subjectIds = subjectList.map(({ id }) => id);
  return fc
    .array(
      fc.record({ id: fc.uuid(), name: text, subjectId: fc.constantFrom(...subjectIds) }),
      {
        minLength: 1,
        maxLength: 4,
      },
    )
    .chain((topicList) =>
      fc.record({
        subjects: fc.constant(subjectList),
        topics: fc.constant(
          topicList.map((topic) => ({
            ...topic,
            note: null,
            checkpoints: {
              earlyBird: false,
              intermediate: false,
              revisionDone: false,
              pro: false,
            },
            createdAt,
          })),
        ),
        sessions: fc.uniqueArray(
          session(
            subjectIds,
            topicList.map(({ id }) => id),
          ),
          { selector: ({ id }) => id, maxLength: 8 },
        ),
        exams: fc.uniqueArray(exam(subjectIds), {
          selector: ({ id }) => id,
          maxLength: 4,
        }),
      }),
    );
});

const byId = <T extends { id: string }>(items: T[]) =>
  [...items].sort((a, b) => a.id.localeCompare(b.id));

describe('Property 13: CSV round trip', () => {
  it('sessions, daily totals and exams come back with all their values', () => {
    fc.assert(
      fc.property(studyData, (source) => {
        const csv = studyDataToCsv(source);
        const records = readRecords(csv);
        const ofType = (type: string) => records.filter((r) => r.recordType === type);
        const orNull = (value: string | undefined) => (value === '' ? null : value);
        const nameIn = (list: { id: string; name: string }[], id: string | null) =>
          list.find((item) => item.id === id)?.name;

        expect(
          byId(
            ofType('session').map((r) => ({
              id: r.id!,
              dayLocal: r.date,
              startedAtUtc: r.startUtc,
              endMs: Date.parse(r.endUtc!),
              tz: r.timezone,
              durationMin: Number(r.durationMinutes),
              subject: orNull(r.subject),
              topic: orNull(r.topic),
              note: orNull(r.note),
              source: r.source,
              subjectId: orNull(r.subjectId),
              topicId: orNull(r.topicId),
            })),
          ),
        ).toEqual(
          byId(
            source.sessions.map((s) => ({
              id: s.id,
              dayLocal: s.dayLocal,
              startedAtUtc: s.startedAtUtc,
              endMs: Date.parse(s.startedAtUtc) + s.durationMin * 60_000,
              tz: s.tz,
              durationMin: s.durationMin,
              subject: nameIn(source.subjects, s.subjectId) ?? s.subjectNameSnapshot,
              topic: nameIn(source.topics, s.topicId) ?? s.topicNameSnapshot,
              note: s.note ?? null,
              source: s.source,
              subjectId: s.subjectId,
              topicId: s.topicId,
            })),
          ),
        );

        expect(
          ofType('daily_total').map((r) => [
            r.date,
            r.timezone,
            Number(r.totalMinutes),
            r.qualifyingDay,
          ]),
        ).toEqual(
          dailyTotals(source.sessions).map((t) => [
            t.day,
            t.tz,
            t.minutes,
            t.minutes >= 360 ? 'yes' : 'no',
          ]),
        );

        expect(
          byId(
            ofType('exam').map((r) => ({
              id: r.id!,
              title: r.examTitle,
              examDateLocal: r.date,
              subject: orNull(r.subject),
              subjectId: orNull(r.subjectId),
              note: orNull(r.note),
            })),
          ),
        ).toEqual(
          byId(
            source.exams.map((e) => ({
              id: e.id,
              title: e.title,
              examDateLocal: e.examDateLocal,
              subject: nameIn(source.subjects, e.subjectId) ?? e.subjectNameSnapshot,
              subjectId: e.subjectId,
              note: e.note,
            })),
          ),
        );

        const risky = parseCsv(csv)
          .flat()
          .filter((cell) => /^\s*[=+\-@]|^[\t\r\n]/.test(cell));
        expect(risky).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
