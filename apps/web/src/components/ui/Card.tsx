/** The surface that everything on a page sits on. */
export const CARD = 'rounded-lg border border-border bg-card text-card-foreground';

interface CardProps {
  /** Address of the section; its heading gets `<id>-heading`. */
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Buttons or figures on the right of the title. */
  actions?: React.ReactNode;
  /** The content reaches the edges, for tables and lists. */
  flush?: boolean;
  /** Rank of the heading on the page. */
  level?: 2 | 3;
  className?: string;
  children: React.ReactNode;
}

/** Titled section of a page. */
export function Card({
  id,
  title,
  description,
  actions,
  flush = false,
  level = 2,
  className = '',
  children,
}: CardProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`min-w-0 scroll-mt-6 ${CARD} ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4">
        <div className="min-w-0">
          <Heading
            id={`${id}-heading`}
            className="text-lg font-semibold leading-snug tracking-tight [overflow-wrap:anywhere]"
          >
            {title}
          </Heading>
          {description && (
            <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {description}
            </p>
          )}
        </div>
        {actions}
      </div>
      <div className={flush ? 'mt-3 border-t border-border' : 'px-5 pb-5 pt-4'}>
        {children}
      </div>
    </section>
  );
}
