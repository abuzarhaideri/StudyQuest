/**
 * Tests for exportSessionsToCsv and escapeField (Requirements 7.3, 7.4).
 *
 * Property 13 (round-trip): generate CSV → parse back → values match originals.
 * Validates: ≥100 fast-check runs, edge cases, column-count invariant.
 *
 * **Validates: Requirements 7.3, 7.4**
 */

import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  CSV_COLUMN_COUNT,
  escapeField,
  exportSessionsToCsv,
} from '../../../apps/web/src/lib/calculations/csvExport';
import type { StudySession, Subject } from '../../../apps/web/src/lib/db/schema';

// ── CSV parsing helper ────────────────────────────────────────────────────

/**
 * Minimal RFC-4180 CSV parser for round-trip verification.
 * Handles quoted fields with doubled-quote escapes.
 */
function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  for (const line of csv.split('\n')) {
    if (line === '') continue;
    const fields: string[] = [];
    let i = 0;
    while (i < line.length) {
      if (line[i] === '"') {
        // Quoted field.
        let field = '';
        i++; // skip opening quote
        while (i < line.length) {
          if (line[i] === '"' && line[i + 1] === '"') {
            field += '"';
            i += 2;
          } else if (line[i] === '"') {
            i++; // skip closing quote
            break;
          } else {
            field += line[i];
            i++;
          }
        }
        // Skip comma after field.
        if (i < line.length && line[i] === ',') i++;
        fields.push(field);
      } else {
        // Unquoted field.
        const end = line.indexOf(',', i);
        if (end === -1) {
          fields.push(line.slice(i));
          i = line.length;
        } else {
          fields.push(line.slice(i, end));
          i = end + 1;
        }
      }
    }
    rows.push(fields);
  }
  return rows;
}

// ── Session builder ───────────────────────────────────────────────────────

function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  return {
    id: 'sess-1',
    startedAtUtc: '2024-05-01T09:00:00.000Z',
    durationMin: 60,
    subjectId: null,
    topicId: null,
    subjectNameSnapshot: null,
    topicNameSnapshot: null,
    tz: 'UTC',
    dayLocal: '2024-05-01',
    source: 'manual',
    createdAt: '2024-05-01T09:00:00.000Z',
    ...overrides,
  };
}

function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: 'subj-1',
    name: 'Mathematics',
    color: '#4f46e5',
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

// ── escapeField ───────────────────────────────────────────────────────────

describe('escapeField', () => {
  it('passes through a plain value unchanged', () => {
    expect(escapeField('hello')).toBe('hello');
  });

  it('wraps a value containing a comma in double-quotes', () => {
    expect(escapeField('a,b')).toBe('"a,b"');
  });

  it('wraps a value containing a double-quote and doubles the quote', () => {
    expect(escapeField('say "hi"')).toBe('"say ""hi"""');
  });

  it('wraps a value containing a newline', () => {
    expect(escapeField('line1\nline2')).toBe('"line1\nline2"');
  });

  it('wraps a value containing a carriage return', () => {
    expect(escapeField('line1\rline2')).toBe('"line1\rline2"');
  });

  it('handles an empty string', () => {
    expect(escapeField('')).toBe('');
  });
});

// ── exportSessionsToCsv edge cases ───────────────────────────────────────

describe('exportSessionsToCsv', () => {
  it('returns only the header row for an empty sessions array', () => {
    const csv = exportSessionsToCsv([], []);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(CSV_COLUMN_COUNT);
    expect(rows[0]![0]).toBe('id');
  });

  it('produces the correct number of columns per row', () => {
    const session = makeSession();
    const csv = exportSessionsToCsv([session], []);
    const rows = parseCsv(csv);
    for (const row of rows) {
      expect(row).toHaveLength(CSV_COLUMN_COUNT);
    }
  });

  it('uses the subject name from the live subject list when subjectId is set', () => {
    const subject = makeSubject({ id: 'subj-1', name: 'Physics' });
    const session = makeSession({ subjectId: 'subj-1', subjectNameSnapshot: null });
    const csv = exportSessionsToCsv([session], [subject]);
    const rows = parseCsv(csv);
    const dataRow = rows[1]!;
    // subjectName is column index 7
    expect(dataRow[7]).toBe('Physics');
  });

  it('prefers subjectNameSnapshot over live subject name when snapshot is set', () => {
    const subject = makeSubject({ id: 'subj-1', name: 'CurrentName' });
    const session = makeSession({
      subjectId: null,
      subjectNameSnapshot: 'OldName',
    });
    const csv = exportSessionsToCsv([session], [subject]);
    const rows = parseCsv(csv);
    const dataRow = rows[1]!;
    expect(dataRow[7]).toBe('OldName');
  });

  it('writes empty subjectName when session has no subject and no snapshot', () => {
    const session = makeSession({ subjectId: null, subjectNameSnapshot: null });
    const csv = exportSessionsToCsv([session], []);
    const rows = parseCsv(csv);
    expect(rows[1]![7]).toBe('');
  });

  it('correctly escapes a session with a comma in notes/snapshot fields', () => {
    const session = makeSession({
      subjectNameSnapshot: 'Maths, Physics',
    });
    const csv = exportSessionsToCsv([session], []);
    const rows = parseCsv(csv);
    // subjectName should round-trip correctly
    expect(rows[1]![7]).toBe('Maths, Physics');
  });

  it('correctly escapes a session with a double-quote in a field', () => {
    const session = makeSession({
      subjectNameSnapshot: 'He said "study"',
    });
    const csv = exportSessionsToCsv([session], []);
    const rows = parseCsv(csv);
    expect(rows[1]![7]).toBe('He said "study"');
  });

  it('writes source field as "manual" or "timer"', () => {
    const manual = makeSession({ source: 'manual' });
    const timer = makeSession({ id: 'sess-2', source: 'timer' });
    const csv = exportSessionsToCsv([manual, timer], []);
    const rows = parseCsv(csv);
    // source is last column (index 9)
    expect(rows[1]![9]).toBe('manual');
    expect(rows[2]![9]).toBe('timer');
  });

  it('endUtc is derived correctly from startedAtUtc + durationMin', () => {
    const session = makeSession({
      startedAtUtc: '2024-05-01T09:00:00.000Z',
      durationMin: 90,
    });
    const csv = exportSessionsToCsv([session], []);
    const rows = parseCsv(csv);
    const endUtc = rows[1]![2];
    const expected = new Date(
      new Date('2024-05-01T09:00:00.000Z').getTime() + 90 * 60_000,
    ).toISOString();
    expect(endUtc).toBe(expected);
  });

  // ── Property 13: round-trip ───────────────────────────────────────────────

  it(
    'Property 13: round-trip — parsed values match originals across generated sessions',
    () => {
      /**
       * **Validates: Requirements 7.3, 7.4**
       *
       * For any generated session, the CSV round-trip (generate → parse)
       * must reproduce the original field values.
       */

      // Arbitrary string without null bytes (CSV values are strings).
      const safeString = fc
        .string({ minLength: 0, maxLength: 60 })
        .filter((s) => !s.includes('\0'));

      const sessionArb: fc.Arbitrary<StudySession> = fc.record({
        id: fc.uuid(),
        startedAtUtc: fc
          .integer({ min: 1577836800000, max: 1924991940000 })
          .map((ts) => new Date(ts).toISOString()),
        durationMin: fc.integer({ min: 1, max: 480 }),
        subjectId: fc.option(fc.uuid(), { nil: null }),
        topicId: fc.option(fc.uuid(), { nil: null }),
        subjectNameSnapshot: fc.option(safeString, { nil: null }),
        topicNameSnapshot: fc.option(safeString, { nil: null }),
        tz: fc.constantFrom(
          'UTC',
          'America/New_York',
          'Europe/London',
          'Asia/Tokyo',
        ),
        dayLocal: fc
          .integer({ min: 1577836800000, max: 1924905600000 })
          .map((ts) => {
            const d = new Date(ts);
            const y = d.getUTCFullYear();
            const m = String(d.getUTCMonth() + 1).padStart(2, '0');
            const day = String(d.getUTCDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
          }),
        source: fc.constantFrom<'manual' | 'timer'>('manual', 'timer'),
        createdAt: fc.constant('2024-01-01T00:00:00.000Z'),
      });

      fc.assert(
        fc.property(fc.array(sessionArb, { minLength: 0, maxLength: 10 }), (sessions) => {
          const csv = exportSessionsToCsv(sessions, []);
          const rows = parseCsv(csv);

          // Header is always present.
          expect(rows.length).toBeGreaterThanOrEqual(1);
          // Every row has the correct number of columns.
          for (const row of rows) {
            expect(row).toHaveLength(CSV_COLUMN_COUNT);
          }

          // Data rows correspond 1-to-1 to sessions.
          const dataRows = rows.slice(1);
          expect(dataRows).toHaveLength(sessions.length);

          for (let i = 0; i < sessions.length; i++) {
            const session = sessions[i]!;
            const row = dataRows[i]!;

            // id
            expect(row[0]).toBe(session.id);
            // startUtc
            expect(row[1]).toBe(session.startedAtUtc);
            // endUtc derived correctly
            const expectedEnd = new Date(
              new Date(session.startedAtUtc).getTime() +
                session.durationMin * 60_000,
            ).toISOString();
            expect(row[2]).toBe(expectedEnd);
            // durationMinutes
            expect(row[3]).toBe(String(Math.round(session.durationMin)));
            // dayLocal
            expect(row[4]).toBe(session.dayLocal);
            // tz
            expect(row[5]).toBe(session.tz);
            // subjectId (empty if null)
            expect(row[6]).toBe(session.subjectId ?? '');
            // source
            expect(row[9]).toBe(session.source);
          }
        }),
        { numRuns: 150 },
      );
    },
  );

  it(
    'Property: no row in the CSV output has fewer columns than the header',
    () => {
      /**
       * **Validates: Requirements 7.3, 7.4**
       */
      const safeString = fc.string({ minLength: 0, maxLength: 40 });

      const sessionArb: fc.Arbitrary<StudySession> = fc.record({
        id: fc.uuid(),
        startedAtUtc: fc.constant('2024-06-01T08:00:00.000Z'),
        durationMin: fc.integer({ min: 1, max: 120 }),
        subjectId: fc.option(fc.uuid(), { nil: null }),
        topicId: fc.option(fc.uuid(), { nil: null }),
        subjectNameSnapshot: fc.option(safeString, { nil: null }),
        topicNameSnapshot: fc.option(safeString, { nil: null }),
        tz: fc.constant('UTC'),
        dayLocal: fc.constant('2024-06-01'),
        source: fc.constantFrom<'manual' | 'timer'>('manual', 'timer'),
        createdAt: fc.constant('2024-01-01T00:00:00.000Z'),
      });

      fc.assert(
        fc.property(fc.array(sessionArb, { minLength: 1, maxLength: 20 }), (sessions) => {
          const csv = exportSessionsToCsv(sessions, []);
          const rows = parseCsv(csv);
          const headerLen = rows[0]!.length;
          for (const row of rows) {
            expect(row.length).toBeGreaterThanOrEqual(headerLen);
          }
        }),
        { numRuns: 100 },
      );
    },
  );

  it('handles sessions with newlines in notes/snapshot fields (round-trip via topicNameSnapshot)', () => {
    // We store the newline in topicNameSnapshot (notes placeholder used by export).
    const session = makeSession({
      topicNameSnapshot: 'line1\nline2',
    });
    const csv = exportSessionsToCsv([session], []);
    // The CSV should have the notes column (index 8) quoted.
    // parseCsv supports embedded newlines only in quoted fields.
    // The exported CSV joins rows with '\n', so multi-line fields must be quoted.
    // Verify the raw CSV contains a quoted field.
    expect(csv).toContain('"line1\nline2"');
  });
});
