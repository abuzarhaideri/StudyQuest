import type { LeaderboardEntry } from '@studyquest/shared';

/** Ranked rows with the public fields only (9.1, 9.3). */
export function LeaderboardTable({
  caption,
  entries,
  ownUsername,
}: {
  caption: string;
  entries: readonly LeaderboardEntry[];
  ownUsername: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <table className="w-full table-fixed text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-14 px-3 py-3 font-medium">
              Rank
            </th>
            <th scope="col" className="px-2 py-3 font-medium">
              Name
            </th>
            <th scope="col" className="w-16 px-2 py-3 text-right font-medium sm:w-24">
              XP
            </th>
            <th scope="col" className="w-20 px-3 py-3 text-right font-medium sm:w-28">
              Streak
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {entries.map((entry) => {
            const own = entry.username === ownUsername;
            return (
              <tr
                key={entry.username}
                aria-current={own || undefined}
                className={own ? 'bg-primary/10' : undefined}
              >
                <td
                  className={`px-3 py-3 font-semibold tabular-nums ${
                    own ? 'border-l-4 border-primary' : 'text-muted-foreground'
                  }`}
                >
                  {entry.rank}
                </td>
                <th scope="row" className="break-words px-2 py-3 font-normal">
                  <span className="mr-2 font-medium text-foreground">
                    {entry.displayName}
                  </span>
                  {own && (
                    <span className="inline-block rounded bg-primary px-1.5 py-0.5 text-xs font-semibold text-primary-foreground">
                      You
                    </span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    @{entry.username}
                  </span>
                </th>
                <td className="px-2 py-3 text-right font-medium tabular-nums text-foreground">
                  {entry.xp}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-foreground">
                  {entry.currentStreak} day{entry.currentStreak === 1 ? '' : 's'}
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
      <strong className="mr-2 inline-block rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-foreground">
        Self-reported
      </strong>
      XP and streaks come from the study time people record themselves. Nobody checks it.
    </p>
  );
}
