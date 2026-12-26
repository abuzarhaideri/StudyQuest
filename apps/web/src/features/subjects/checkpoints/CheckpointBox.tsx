'use client';

import { useState } from 'react';

/** One checkpoint of a topic in a list, ticked in place. */
export function CheckpointBox({
  done,
  label,
  text,
  onToggle,
}: {
  done: boolean;
  /** With the name of the topic, for screen readers. */
  label: string;
  /** Shown below the box where no column heading names it. */
  text?: string;
  onToggle: (done: boolean) => Promise<void>;
}) {
  /** Shown at once; the stored value follows, or comes back if saving failed. */
  const [unsaved, setUnsaved] = useState<boolean | null>(null);
  return (
    <label
      className={`mx-auto flex min-h-11 min-w-11 cursor-pointer flex-col items-center gap-1 ${
        text === undefined
          ? 'w-11 justify-center lg:min-h-8 lg:w-8 lg:min-w-8'
          : // From the top: boxes stay in line when a text needs two lines.
            'pt-2 text-center'
      }`}
    >
      <input
        type="checkbox"
        aria-label={label}
        checked={unsaved ?? done}
        onChange={async (event) => {
          const next = event.target.checked;
          setUnsaved(next);
          await onToggle(next);
          // Unless it was changed again meanwhile.
          setUnsaved((current) => (current === next ? null : current));
        }}
        className="h-[1.125rem] w-[1.125rem] shrink-0 hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      />
      {text && <span className="text-xs text-muted-foreground">{text}</span>}
    </label>
  );
}
