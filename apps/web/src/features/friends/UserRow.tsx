import type { PublicUser } from '@studyquest/shared';

/** List item for another user, with whatever can be done about them on the right. */
export function UserRow({
  user,
  badge,
  children,
}: {
  user: PublicUser;
  badge?: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-40 break-words text-sm">
        <span className="font-medium text-foreground">{user.displayName}</span>
        {badge && (
          <span className="ml-2 inline-block rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground">
            {badge}
          </span>
        )}
        <span className="block text-xs text-muted-foreground">@{user.username}</span>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </li>
  );
}
