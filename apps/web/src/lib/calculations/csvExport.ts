/**
 * csvExport — browser-compatible CSV generation and download for sessions.
 *
 * Requirements: 7.3, 7.4.
 *
 * Column schema (documented here as the authoritative reference):
 *
 *   id           — session UUID
 *   startUtc     — ISO-8601 UTC start time (YYYY-MM-DDTHH:mm:ss.sssZ)
 *   endUtc       — ISO-8601 UTC end time, derived from startUtc + durationMinutes
 *   durationMinutes — session duration in whole minutes
 *   dayLocal     — 'YYYY-MM-DD' local date key stored immutably at session creation
 *   tz           — IANA timezone identifier stored with the session
 *   subjectId    — subject UUID or empty string when null
 *   subjectName  — snapshot name if detached; live subject name if still linked; empty if none
 *   notes        — session notes (empty string if null)
 *   source       — 'manual' | 'timer'
 *
 * CSV escaping rules: values containing commas, double-quotes, or newlines
 * are enclosed in double-quotes; internal double-quotes are doubled ("").
 * All fields are always emitted (even if empty), with no trailing newline.
 */

import type { StudySession, Subject } from '../db/schema';

// ── CSV escaping ──────────────────────────────────────────────────────────

/**
 * Escape a single CSV field value.
 * - If the value contains a comma, double-quote or newline it is
 *   wrapped in double-quotes and internal quotes are doubled.
 * - Otherwise the raw value is returned.
 */
export function escapeField(value: string): string {
  if (
    value.includes('"') ||
    value.includes(',') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// ── Header ────────────────────────────────────────────────────────────────

const HEADER_FIELDS = [
  'id',
  'startUtc',
  'endUtc',
  'durationMinutes',
  'dayLocal',
  'tz',
  'subjectId',
  'subjectName',
  'notes',
  'source',
] as const;

export type CsvColumn = (typeof HEADER_FIELDS)[number];

/** Number of columns (for the round-trip property: every row must have this many). */
export const CSV_COLUMN_COUNT = HEADER_FIELDS.length;

// ── Main export ───────────────────────────────────────────────────────────

/**
 * Generates a CSV string from an array of sessions and a subjects lookup.
 *
 * Requirements 7.3, 7.4.
 *
 * @param sessions  Sessions from IndexedDB (may be empty).
 * @param subjects  Live subject list; used for name lookup when snapshot is null.
 * @returns         Complete CSV string with header row; rows separated by '\n'.
 */
export function exportSessionsToCsv(
  sessions: StudySession[],
  subjects: Subject[],
): string {
  const subjectById = new Map<string, Subject>(subjects.map((s) => [s.id, s]));

  const header = HEADER_FIELDS.join(',');

  if (sessions.length === 0) return header;

  const rows = sessions.map((session) => {
    const startMs = new Date(session.startedAtUtc).getTime();
    const endMs = startMs + session.durationMin * 60_000;
    const endUtc = new Date(endMs).toISOString();

    // Subject name: prefer snapshot (preserved even if subject deleted),
    // then live lookup, then empty string.
    let subjectName = '';
    if (session.subjectNameSnapshot) {
      subjectName = session.subjectNameSnapshot;
    } else if (session.subjectId) {
      subjectName = subjectById.get(session.subjectId)?.name ?? '';
    }

    const fields: string[] = [
      session.id,
      session.startedAtUtc,
      endUtc,
      String(Math.round(session.durationMin)),
      session.dayLocal,
      session.tz,
      session.subjectId ?? '',
      subjectName,
      session.topicNameSnapshot ?? '',
      session.source,
    ];

    return fields.map(escapeField).join(',');
  });

  return [header, ...rows].join('\n');
}

// ── Browser download ──────────────────────────────────────────────────────

/**
 * Triggers a file download in the browser.
 * Guard with typeof window !== 'undefined' so this is safe on SSR paths.
 *
 * Requirements 7.3.
 */
export function downloadCsv(filename: string, csv: string): void {
  if (typeof window === 'undefined') return;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
