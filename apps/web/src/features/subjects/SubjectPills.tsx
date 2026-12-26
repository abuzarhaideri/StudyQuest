import Link from 'next/link';
import type { Subject } from '@/lib/db/schema';
import { isPlainClick, openFragment } from '@/hooks/useFragment';
import { pillClass } from '@/components/ui/buttonStyles';
import { subjectPath } from './topicAddress';

/** Switches between all topics (the home page) and the page of one subject. */
export function SubjectPills({
  subjects,
  currentId,
  children,
}: {
  subjects: readonly Subject[];
  /** Null on the home page. */
  currentId: string | null;
  /** Follows the last pill. */
  children?: React.ReactNode;
}) {
  return (
    <nav aria-label="Subjects">
      <ul className="flex flex-wrap items-center gap-2">
        <li>
          <Link
            href="/"
            aria-current={currentId === null ? 'page' : undefined}
            className={pillClass(currentId === null)}
          >
            All
          </Link>
        </li>
        {subjects.map(({ id, name }) => (
          <li key={id} className="min-w-0 max-w-[16rem]">
            <Link
              href={subjectPath(id)}
              aria-current={currentId === id ? 'page' : undefined}
              onClick={(event) => {
                if (currentId === null || !isPlainClick(event)) return;
                event.preventDefault();
                openFragment(id);
              }}
              className={pillClass(currentId === id)}
            >
              <span className="truncate">{name}</span>
            </Link>
          </li>
        ))}
        {children && <li>{children}</li>}
      </ul>
    </nav>
  );
}
