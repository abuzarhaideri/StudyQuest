/**
 * StudyQuest web app — shared-package usage marker (task 1.3).
 * Constants, DTO types and Zod schemas come from @studyquest/shared.
 */
import {
  QUALIFYING_MINUTES,
  STREAK_BONUS_INTERVAL_DAYS,
  STREAK_BONUS_XP,
  XP_PER_QUALIFYING_DAY,
  type DailySummaryRequest,
} from '@studyquest/shared';

export type { DailySummaryRequest };

export default function HomePage() {
  const qualifyingGoal = QUALIFYING_MINUTES;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-4xl font-bold tracking-tight">StudyQuest</h1>
      <p className="text-muted-foreground">
        Track study hours, keep streaks, and level up. Local-first and private.
      </p>
      <p className="text-sm text-muted-foreground">
        Daily goal: {qualifyingGoal} minutes · {XP_PER_QUALIFYING_DAY} XP per qualifying
        day · +{STREAK_BONUS_XP} XP every {STREAK_BONUS_INTERVAL_DAYS} days
      </p>
    </main>
  );
}
