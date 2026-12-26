import type { PublicUser } from '@studyquest/shared';

/** List item for another user, with whatever can be done about them on the right. */
export function UserRow({
  user,
  badge,
  detail,
  children,
}: {
  user: PublicUser;
  badge?: string;
  /** Beside the username. */
  detail?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-3 px-5 py-3">
      <span
        aria-hidden="true"
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-highlight font-semibold text-accent"
      >
        {[...user.displayName][0]?.toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 basis-28 break-words text-[0.9375rem]">
        <span className="font-medium text-foreground">{user.displayName}</span>
        {badge && (
          <span className="ml-2 inline-block rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
            {badge}
          </span>
        )}
        <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          <span>@{user.username}</span>
          {detail}
        </span>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </li>
  );
}
