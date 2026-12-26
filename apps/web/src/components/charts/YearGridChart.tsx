'use client';

import { useEffect, useRef } from 'react';
import { studyLevel, type StudyLevel, type YearGrid } from '@/lib/calculations/calendar';
import { formatDay, formatDays, formatMinutes } from '@/lib/calculations/format';

const CELL = 18;
const STEP = 21;
const LABELS = 28;

const FILLS: Record<StudyLevel, string> = {
  0: 'var(--color-muted)',
  1: 'var(--color-level-1)',
  2: 'var(--color-level-2)',
  3: 'var(--color-level-3)',
};
const LEVELS: readonly StudyLevel[] = [0, 1, 2, 3];

/** A square per day for the past year, one column per week from Monday to Sunday. */
export function YearGridChart({ grid }: { grid: YearGrid }) {
  const scroller = useRef<HTMLDivElement>(null);
  // Too wide for a phone: start with the newest weeks in view.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, []);

  const width = grid.weeks.length * STEP - (STEP - CELL);
  return (
    <figure>
      <div
        ref={scroller}
        role="region"
        aria-label="Study days of the past year"
        tabIndex={0}
        className="relative overflow-x-auto rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-card"
      >
        <svg
          role="img"
          aria-label={`Study time per day in the past year: goal reached on ${formatDays(grid.goalDays)}, ${formatMinutes(grid.studiedMinutes)} in total.`}
          viewBox={`0 0 ${width} ${LABELS + 7 * STEP - (STEP - CELL)}`}
          className="block w-full min-w-[42rem]"
        >
          {grid.months.map(({ column, day }) => (
            <text
              key={day}
              x={column * STEP}
              y={16}
              // In units of the drawing, which is scaled down on narrow screens.
              className="text-[18px] xl:text-[14px]"
              fill="var(--color-muted-foreground)"
            >
              {formatDay(day, { month: 'short' })}
            </text>
          ))}
          {grid.weeks.map((week, column) =>
            week.map(({ day, minutes }, row) => (
              <rect
                key={day}
                x={column * STEP}
                y={LABELS + row * STEP}
                width={CELL}
                height={CELL}
                rx={3.5}
                fill={FILLS[studyLevel(minutes)]}
              >
                <title>{`${formatDay(day)}: ${formatMinutes(minutes)}`}</title>
              </rect>
            )),
          )}
        </svg>
      </div>
      <figcaption className="mt-3 flex items-center justify-end gap-2 text-[0.8125rem] text-muted-foreground">
        <span className="mr-0.5">0h</span>
        {LEVELS.map((level) => (
          <span
            key={level}
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-[3px] forced-color-adjust-none"
            style={{ background: FILLS[level] }}
          />
        ))}
        <span className="ml-0.5">6h or more</span>
      </figcaption>
    </figure>
  );
}
