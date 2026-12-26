import { colorOfGroup, subjectColors } from '@/features/subjects/subjectColors';
import { formatHour, formatMinutes, formatTime } from '@/lib/calculations/format';
import type { Today } from './useToday';

/** Today as a line: when each subject was studied, and what time it is now. */
export function DayLine({ today: { line, subjects, tz, nowMs } }: { today: Today }) {
  const colors = subjectColors(subjects);
  const names = new Map(line.subjects.map(({ key, name }) => [key, name]));
  const spoken = line.blocks.map(
    ({ subjectKey, startMs, endMs }) =>
      `${names.get(subjectKey) ?? 'Study'} ${formatTime(startMs, tz)} to ${formatTime(endMs, tz)}`,
  );
  return (
    <div>
      <div
        role="img"
        aria-label={`Today: ${spoken.length > 0 ? spoken.join(', ') : 'nothing studied yet'}. It is ${formatTime(nowMs, tz)}.`}
        className="relative h-12 rounded-lg bg-muted forced-color-adjust-none"
      >
        {line.blocks.map(({ subjectKey, startMs, left, width }) => (
          <span
            key={startMs}
            className="absolute inset-y-0 min-w-0.5 rounded-md"
            style={{
              left: `${left}%`,
              width: `${width}%`,
              background: colorOfGroup(subjectKey, colors),
            }}
          />
        ))}
        <span
          className="absolute -inset-y-1.5 w-0.5 rounded-full bg-foreground"
          style={{ left: `calc(${line.nowLeft}% - 1px)` }}
        />
      </div>
      <div
        aria-hidden="true"
        className="relative mt-3 h-5 text-[0.8125rem] text-muted-foreground"
      >
        {line.ticks.map(({ atMs, left }, index) => {
          let shift = '-translate-x-1/2';
          if (index === 0) shift = '';
          else if (index === line.ticks.length - 1) shift = '-translate-x-full';
          return (
            <span
              key={atMs}
              className={`absolute whitespace-nowrap ${shift} ${
                index % 2 === 1 ? 'hidden sm:inline' : ''
              }`}
              style={{ left: `${left}%` }}
            >
              {formatHour(atMs, tz)}
            </span>
          );
        })}
      </div>
      {line.subjects.length > 0 && (
        <ul
          aria-label="Studied today"
          className="mt-4 flex flex-wrap gap-x-7 gap-y-2 text-[0.9375rem]"
        >
          {line.subjects.map(({ key, name, minutes }) => (
            <li key={key} className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-[3px] forced-color-adjust-none"
                style={{ background: colorOfGroup(key, colors) }}
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              <span className="shrink-0 text-muted-foreground">
                {formatMinutes(minutes)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
