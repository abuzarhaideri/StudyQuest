import { describe, expect, it } from 'vitest';
import { computeSyncEntries } from '../../../apps/web/src/lib/calculations/syncSummary';
import { makeSession } from '../helpers/history';

describe('computeSyncEntries (8.6)', () => {
  it('returns nothing without sessions', () => {
    expect(computeSyncEntries([])).toEqual([]);
  });

  it('returns exactly day, timezone and minutes, ascending, and nothing private', () => {
    const entries = computeSyncEntries([
      makeSession({
        startedAtUtc: '2024-04-12T12:00:00.000Z',
        tz: 'America/Chicago',
        note: 'private',
        subjectNameSnapshot: 'private',
      }),
      makeSession({ startedAtUtc: '2024-04-10T23:00:00.000Z', durationMin: 120 }),
    ]);
    expect(entries).toStrictEqual([
      { day: '2024-04-10', tz: 'UTC', minutes: 60 },
      { day: '2024-04-11', tz: 'UTC', minutes: 60 },
      { day: '2024-04-12', tz: 'America/Chicago', minutes: 60 },
    ]);
  });

  it('counts overlapping sessions once', () => {
    const entries = computeSyncEntries([
      makeSession({ startedAtUtc: '2024-04-02T09:00:00.000Z' }),
      makeSession({ startedAtUtc: '2024-04-02T09:30:00.000Z' }),
    ]);
    expect(entries.map(({ minutes }) => minutes)).toEqual([90]);
  });

  it('caps a day at 1440 minutes and moves the rest to the next day', () => {
    const entries = computeSyncEntries([
      makeSession({ startedAtUtc: '2024-08-01T00:00:00.000Z', durationMin: 1500 }),
    ]);
    expect(entries.map(({ minutes }) => minutes)).toEqual([1440, 60]);
  });

  it('leaves out days with less than a whole minute', () => {
    expect(computeSyncEntries([makeSession({ durationMin: 0.5 })])).toEqual([]);
  });
});
