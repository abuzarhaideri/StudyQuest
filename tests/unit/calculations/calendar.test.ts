import { describe, expect, it } from 'vitest';
import {
  monthCalendar,
  studyLevel,
  yearGrid,
} from '../../../apps/web/src/lib/calculations/calendar';

describe('studyLevel', () => {
  it.each([
    [0, 0],
    [1, 1],
    [179, 1],
    [180, 2],
    [359, 2],
    [360, 3],
    [1440, 3],
  ])('%i minutes are level %i', (minutes, level) => {
    expect(studyLevel(minutes)).toBe(level);
  });
});

describe('monthCalendar', () => {
  it.each([
    ['2026-12-26', 1, 31], // the 1st is a Tuesday
    ['2024-02-29', 3, 29],
    ['2026-02-01', 6, 28], // the 1st is a Sunday
    ['2026-06-30', 0, 30], // the 1st is a Monday
    ['2025-01-31', 2, 31],
  ])('%s: %i empty cells, %i days', (today, leading, count) => {
    const month = monthCalendar([{ day: today, minutes: 70 }], today);
    expect(month.leading).toBe(leading);
    expect(month.days).toHaveLength(count);
    expect(month.days[0]?.day).toBe(`${today.slice(0, 7)}-01`);
    expect(month.days.find(({ day }) => day === today)?.minutes).toBe(70);
  });
});

describe('yearGrid', () => {
  it('ends today and starts on a Monday, 53 weeks in all', () => {
    const { weeks } = yearGrid([], '2026-12-26'); // a Saturday
    expect(weeks).toHaveLength(53);
    expect(weeks[0]?.[0]?.day).toBe('2025-12-22');
    expect(weeks.slice(0, -1).every((week) => week.length === 7)).toBe(true);
    expect(weeks[52]?.map(({ day }) => day)).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
  });

  it('labels every month at the week of its first day', () => {
    const { months, weeks } = yearGrid([], '2026-12-26');
    expect(months.map(({ day }) => day.slice(0, 7))).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`),
    );
    for (const { column, day } of months) {
      expect(weeks[column]?.some((entry) => entry.day === day)).toBe(true);
    }
  });

  it('counts goal days and time inside the grid only', () => {
    const { goalDays, studiedMinutes } = yearGrid(
      [
        { day: '2025-12-21', minutes: 600 },
        { day: '2025-12-22', minutes: 360 },
        { day: '2026-12-26', minutes: 10 },
      ],
      '2026-12-26',
    );
    expect({ goalDays, studiedMinutes }).toEqual({ goalDays: 1, studiedMinutes: 370 });
  });
});
