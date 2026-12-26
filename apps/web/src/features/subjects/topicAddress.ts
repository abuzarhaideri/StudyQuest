/** `<subject id>` or `<subject id>/<topic id>`, as carried in the fragment. */
export interface TopicAddress {
  subjectId: string;
  topicId: string | null;
}

export function toFragment({ subjectId, topicId }: TopicAddress): string {
  return topicId === null ? subjectId : `${subjectId}/${topicId}`;
}

export function parseFragment(fragment: string): TopicAddress {
  const [subjectId = '', topicId] = fragment.split('/');
  return { subjectId, topicId: topicId || null };
}

export function subjectPath(subjectId: string, topicId: string | null = null): string {
  return `/subjects/detail#${toFragment({ subjectId, topicId })}`;
}
