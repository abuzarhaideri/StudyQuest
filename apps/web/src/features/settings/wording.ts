export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function listed(parts: string[]): string {
  return parts.length < 2
    ? parts.join('')
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Such as "2 subjects and 14 sessions", or '' if every count is 0. */
export function listedCounts(counts: {
  subjects: number;
  topics: number;
  sessions: number;
  exams: number;
}): string {
  return listed(
    (['subject', 'topic', 'session', 'exam'] as const)
      .filter((noun) => counts[`${noun}s`] > 0)
      .map((noun) => plural(counts[`${noun}s`], noun)),
  );
}
