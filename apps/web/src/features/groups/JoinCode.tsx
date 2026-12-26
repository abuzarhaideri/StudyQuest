'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/Card';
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
    <Card
      id="join-code"
      title="Join code"
      description="Anyone with this code can join the group. Make a new one to stop an old code from working."
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="select-all break-all font-mono text-2xl font-semibold tracking-widest">
          {code}
        </p>
        <div className="flex flex-wrap gap-2">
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
      </div>
      <p role="status" className="mt-3 text-sm text-muted-foreground empty:mt-0">
        {copied === 'yes' && 'Code copied.'}
        {copied === 'failed' && 'It could not be copied. Select the code and copy it.'}
      </p>
    </Card>
  );
}
