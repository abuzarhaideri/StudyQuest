import type { Subject } from '@/lib/db/schema';

/** For study time without a subject, or whose subject was deleted. */
export const NO_SUBJECT_COLOR = 'var(--color-muted-foreground)';

const DEFAULT_COLORS = 5;

const defaultColor = (index: number) =>
  `var(--color-subject-${(index % DEFAULT_COLORS) + 1})`;

/**
 * The colour of each subject by id: the chosen one, or the next of the theme's colours
 * in order of creation, so that adding a subject never recolours the others.
 */
export function subjectColors(subjects: readonly Subject[]): ReadonlyMap<string, string> {
  return new Map(
    [...subjects]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .map(({ id, color }, index) => [id, color ?? defaultColor(index)]),
  );
}

/** What a new subject gets, or an existing one without a colour of its own. */
export function automaticColor(subjects: readonly Subject[], id?: string): string {
  const own = subjects.find((subject) => subject.id === id);
  if (own) {
    const others = subjects.map((subject) =>
      subject === own ? { ...own, color: null } : subject,
    );
    return subjectColors(others).get(own.id) ?? NO_SUBJECT_COLOR;
  }
  return defaultColor(subjects.length);
}

/** Same as `subjectColors`, for the keys that `minutesBySubject` gives to its groups. */
export function colorOfGroup(key: string, colors: ReadonlyMap<string, string>): string {
  return colors.get(key.replace(/^subject:/, '')) ?? NO_SUBJECT_COLOR;
}
