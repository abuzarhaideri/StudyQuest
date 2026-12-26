'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { buttonClass } from '@/components/ui/buttonStyles';

/** The owner's view of the join code (10.1). */
export function JoinCode({ code, onRotate }: { code: string; onRotate: () => void }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  useEffect(() => setCopied(null), [code]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('yes');
    } catch {
      // Not available without HTTPS, or refused by the user.
      setCopied('failed');
    }
  }

  return (
    <section
      aria-labelledby="join-code-heading"
      className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <h2 id="join-code-heading" className="text-base font-semibold">
        Join code
      </h2>
      <p className="select-all break-all font-mono text-2xl font-semibold tracking-widest text-foreground">
        {code}
      </p>
      <p className="text-sm text-muted-foreground">
        Anyone with this code can join the group. Make a new one to stop an old code from
        working.
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void copy()}
          className={buttonClass('secondary')}
        >
          {copied === 'yes' ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          Copy code
        </button>
        <button type="button" onClick={onRotate} className={buttonClass('secondary')}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          New code
        </button>
      </div>
      <p role="status" className="text-sm empty:!mt-0 text-muted-foreground">
        {copied === 'yes' && 'Code copied.'}
        {copied === 'failed' && 'It could not be copied. Select the code and copy it.'}
      </p>
    </section>
  );
}
