interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons on the right. */
  actions?: React.ReactNode;
  /** Set where focus moves to the heading. */
  id?: string;
}

/** Every page starts with this: its name, one line about it, and what can be done. */
export function PageHeader({ title, description, actions, id }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:flex-nowrap">
      <div className="min-w-0 max-w-3xl sm:flex-1">
        <h1
          id={id}
          tabIndex={id === undefined ? undefined : -1}
          className="text-balance text-2xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere] focus:outline-none sm:text-[1.875rem]"
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-pretty text-[0.9375rem] text-muted-foreground [overflow-wrap:anywhere]">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>
      )}
    </div>
  );
}
