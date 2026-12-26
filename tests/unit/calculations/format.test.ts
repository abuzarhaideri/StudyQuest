import { describe, expect, it } from 'vitest';
import {
  countdown,
  formatDay,
  formatDays,
  formatHour,
  formatMinutes,
  formatMinutesShort,
  formatRecentDay,
  formatTime,
} from '../../../apps/web/src/lib/calculations/format';

describe('formatMinutes', () => {
  it.each([
    [0, '0m'],
    [59, '59m'],
    [60, '1h'],
    [95, '1h 35m'],
    [1440, '24h'],
  ])('%i is %s', (minutes, text) => expect(formatMinutes(minutes)).toBe(text));
});

describe('formatMinutesShort', () => {
  it.each([
    [0, '0m'],
    [59, '59m'],
    [60, '1h'],
    [95, '1.5h'],
    [359, '5.9h'],
    [360, '6h'],
    [1440, '24h'],
  ])('%i is %s', (minutes, text) => expect(formatMinutesShort(minutes)).toBe(text));
});

describe('formatDay', () => {
  it('shows the date of the key, whatever the timezone of the device', () => {
    expect(formatDay('2024-03-01', { month: 'short', day: 'numeric' })).toBe('Mar 1');
  });

  it('includes weekday and year unless told otherwise', () => {
    expect(formatDay('2026-12-26')).toBe('Sat, Dec 26, 2026');
  });
});

describe('formatTime', () => {
  it('shows the wall clock of the given timezone', () => {
    const noonUtc = Date.parse('2026-01-05T12:05:00.000Z');
    expect(formatTime(noonUtc, 'UTC')).toMatch(/^12:05/);
    expect(formatTime(noonUtc, 'Asia/Karachi')).toMatch(/^(05|17):05/);
  });
});

describe('formatHour', () => {
  it('leaves out the minutes of a 12-hour clock only', () => {
    const six = Date.parse('2026-01-05T06:00:00.000Z');
    expect(formatHour(six, 'UTC')).toMatch(/^(6 AM|06:00)$/);
    // Where the zone is off by half an hour, the minutes stay.
    expect(formatHour(six, 'Asia/Kolkata')).toContain('11:30');
  });
});

describe('formatDays', () => {
  it.each([
    [0, '0 days'],
    [1, '1 day'],
    [2, '2 days'],
  ])('%i is %s', (count, text) => expect(formatDays(count)).toBe(text));
});

describe('countdown', () => {
  it.each([
    ['2026-03-07', 'today'],
    ['2026-03-08', 'in 1 day'],
    // Across the start of summer time.
    ['2026-03-11', 'in 4 days'],
  ])('%s is %s', (day, text) => expect(countdown(day, '2026-03-07')).toBe(text));
});

describe('formatRecentDay', () => {
  it.each([
    ['2026-01-01', 'Today'],
    ['2025-12-31', 'Yesterday'],
    ['2025-12-30', 'Dec 30, 2025'],
  ])('%s is %s', (day, text) => expect(formatRecentDay(day, '2026-01-01')).toBe(text));

  it('names the year only when it is another one', () => {
    expect(formatRecentDay('2026-01-05', '2026-03-01')).toBe('Jan 5');
  });
});
