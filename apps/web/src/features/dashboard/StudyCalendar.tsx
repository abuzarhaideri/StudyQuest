import { QUALIFYING_MINUTES, isQualifyingDay } from '@studyquest/shared';
import { Card } from '@/components/ui/Card';
import type { MonthCalendar } from '@/lib/calculations/calendar';
import { formatDay, formatDays, formatMinutes } from '@/lib/calculations/format';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function describe({ days }: MonthCalendar, month: string): string {
  const goal = days.filter(({ minutes }) => isQualifyingDay(minutes)).length;
  const less = days.filter(({ minutes }) => minutes > 0).length - goal;
  const total = days.reduce((sum, { minutes }) => sum + minutes, 0);
  return `${month}: goal reached on ${formatDays(goal)}, some study on ${formatDays(less)}, ${formatMinutes(total)} in total.`;
}

/** A ring that closes as the day gets closer to the goal. */
function ring(minutes: number): React.CSSProperties {
  const percent = (minutes / QUALIFYING_MINUTES) * 100;
  return {
    background: `radial-gradient(closest-side, var(--color-card) 80%, transparent 82%), conic-gradient(var(--color-primary) ${percent}%, var(--color-muted) 0)`,
  };
}

/** The current month: which days reached the goal, and how close the others came. */
export function StudyCalendar({
  calendar,
  today,
}: {
  calendar: MonthCalendar;
  today: string;
}) {
  const month = formatDay(today, { month: 'long' });
  const goalDays = calendar.days.filter(({ minutes }) => isQualifyingDay(minutes)).length;
  return (
    <Card
      id="calendar"
      title={month}
      actions={
        <span className="text-sm text-muted-foreground">
          {goalDays} goal {goalDays === 1 ? 'day' : 'days'}
        </span>
      }
    >
      <div
        role="img"
        aria-label={describe(calendar, month)}
        className="mx-auto grid max-w-sm grid-cols-7 gap-y-1 bg-card forced-color-adjust-none text-center text-[0.8125rem] tabular-nums"
      >
        {WEEKDAYS.map((name, index) => (
          <span key={index} className="pb-1 text-xs text-muted-foreground">
            {name}
          </span>
        ))}
        {calendar.days.map(({ day, minutes }, index) => {
          const goal = isQualifyingDay(minutes);
          let look = 'text-muted-foreground';
          if (goal) look = 'bg-primary font-semibold text-primary-foreground';
          else if (minutes > 0) look = 'text-foreground';
          else if (day === today) look = 'bg-muted text-foreground';
          return (
            <span
              key={day}
              title={`${formatDay(day)}: ${formatMinutes(minutes)}`}
              style={{
                ...(index === 0 && { gridColumnStart: calendar.leading + 1 }),
                ...(minutes > 0 && !goal && ring(minutes)),
              }}
              className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full ${look} ${
                day === today ? 'font-bold underline underline-offset-2' : ''
              }`}
            >
              {index + 1}
            </span>
          );
        })}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-full bg-primary forced-color-adjust-none"
          />
          6 hours or more
        </li>
        <li className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-full forced-color-adjust-none"
            style={ring(QUALIFYING_MINUTES / 2)}
          />
          Part of it
        </li>
      </ul>
    </Card>
  );
}
