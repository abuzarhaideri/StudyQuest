import { Flame } from 'lucide-react';
import type { LeaderboardEntry, LeaderboardResponse } from '@studyquest/shared';
import { CARD } from '@/components/ui/Card';
import { formatDay, formatMinutes } from '@/lib/calculations/format';

/** In rem, so that large text in the browser settings counts as narrow too. */
const WIDE = 'max-[22rem]:hidden';
const NARROW = 'hidden max-[22rem]:block';

/** Ranked rows with the public fields only (9.1, 9.3). */
export function LeaderboardTable({
  caption,
  entries,
  month,
  ownUsername,
}: {
  caption: string;
  entries: readonly LeaderboardEntry[];
  /** The month the study time is from. */
  month: LeaderboardResponse['month'];
  ownUsername: string;
}) {
  const monthName = (length: 'long' | 'short') =>
    formatDay(`${month}-01`, { month: length });
  const head = 'border-b border-border bg-background/60 px-1 py-3 font-medium sm:px-3';
  return (
    <div className={`overflow-hidden ${CARD}`}>
      <table className="w-full table-fixed border-separate border-spacing-0 text-left text-[0.9375rem]">
        <caption className="sr-only">{caption}</caption>
        <thead className="text-[0.8125rem] text-muted-foreground">
          <tr>
            <th scope="col" className={`w-10 text-right sm:w-16 ${head}`}>
              Rank
            </th>
            <th scope="col" className={`${head} pl-3 sm:pl-5`}>
              Name
            </th>
            <th scope="col" className={`w-[3.25rem] sm:w-32 ${head} ${WIDE}`}>
              Streak
            </th>
            <th scope="col" className={`w-[3.25rem] text-right sm:w-32 ${head} ${WIDE}`}>
              <span className="sr-only">Study time in {monthName('long')}</span>
              <span aria-hidden="true">
                <span className="sm:hidden">{monthName('short')}</span>
                <span className="hidden sm:inline">{monthName('long')}</span>
              </span>
            </th>
            <th scope="col" className={`w-16 text-right sm:w-28 ${head} !pr-3 sm:!pr-5`}>
              XP
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const own = entry.username === ownUsername;
            return (
              <tr
                key={entry.username}
                aria-current={own || undefined}
                className={`[&:not(:first-child)>*]:border-t [&>*]:border-border ${own ? '[&>*]:bg-highlight/70' : ''}`}
              >
                <td
                  className={`px-1 py-3 text-right font-medium tabular-nums sm:px-3 ${
                    own ? '' : 'text-muted-foreground'
                  }`}
                >
                  {entry.rank}
                </td>
                <th
                  scope="row"
                  className="py-3 pl-3 pr-1.5 font-normal [overflow-wrap:anywhere] sm:pl-5"
                >
                  <span className="mr-2 font-medium">{entry.displayName}</span>
                  {own && (
                    <span className="mr-2 inline-block whitespace-nowrap rounded bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
                      You
                    </span>
                  )}
                  <span className="text-sm text-muted-foreground max-sm:block">
                    @{entry.username}
                  </span>
                  <span className={`text-sm text-muted-foreground ${NARROW}`}>
                    {entry.currentStreak > 0 && `${entry.currentStreak}-day streak, `}
                    {formatMinutes(entry.monthMinutes)}
                  </span>
                </th>
                <td className={`px-1 py-3 sm:px-3 ${WIDE}`}>
                  {entry.currentStreak > 0 ? (
                    <span className="flex items-center gap-1 font-medium tabular-nums sm:gap-2">
                      <Flame
                        className="h-4 w-4 shrink-0 text-streak"
                        aria-hidden="true"
                      />
                      <span>
                        {entry.currentStreak}
                        <span className="max-sm:sr-only">
                          {entry.currentStreak === 1 ? ' day' : ' days'}
                        </span>
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </td>
                <td className={`px-1 py-3 text-right tabular-nums sm:px-3 ${WIDE}`}>
                  {/* Whole hours where the name needs the room. */}
                  <span className="max-sm:sr-only">
                    {formatMinutes(entry.monthMinutes)}
                  </span>
                  <span aria-hidden="true" className="sm:hidden">
                    {entry.monthMinutes < 60
                      ? formatMinutes(entry.monthMinutes)
                      : `${Math.floor(entry.monthMinutes / 60)}h`}
                  </span>
                </td>
                <td className="py-3 pl-1.5 pr-3 text-right font-medium tabular-nums sm:pl-3 sm:pr-5">
                  {entry.xp.toLocaleString('en-US')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Required wherever scores are shown (8.11, 9.1). */
export function SelfReportedNote() {
  return (
    <p className="text-sm text-muted-foreground">
      <strong className="font-semibold text-foreground">Self-reported.</strong> Hours, XP
      and streaks come from the study time people record themselves. Nobody checks it.
    </p>
  );
}
