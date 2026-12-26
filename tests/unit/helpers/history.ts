import type { StudySession } from '../../../apps/web/src/lib/db/schema';

/** Local date parts via formatToParts, deliberately not shared with the code under test. */
const formatters = new Map<string, Intl.DateTimeFormat>();
export function localDate(ms: number, tz: string): string {
  let formatter = formatters.get(tz);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    formatters.set(tz, formatter);
  }
  const parts = formatter.formatToParts(ms);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month').padStart(2, '0')}-${part('day').padStart(2, '0')}`;
}

export function shiftDay(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + amount * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function makeSession(overrides: Partial<StudySession> = {}): StudySession {
  const startedAtUtc = overrides.startedAtUtc ?? '2024-05-01T09:00:00.000Z';
  const tz = overrides.tz ?? 'UTC';
  return {
    id: 'session-1',
    startedAtUtc,
    durationMin: 60,
    subjectId: null,
    topicId: null,
    subjectNameSnapshot: null,
    topicNameSnapshot: null,
    tz,
    dayLocal: localDate(Date.parse(startedAtUtc), tz),
    source: 'manual',
    createdAt: startedAtUtc,
    ...overrides,
  };
}
