import { describe, expect, it } from 'vitest';
import {
  formatDay,
  formatMinutes,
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
