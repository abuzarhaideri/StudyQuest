'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { BusyButton } from '@/components/ui/BusyButton';
import { userMessage } from '@/lib/db/errors';
import { exportStudyData } from './exportStudyData';

export function ExportButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      await exportStudyData();
    } catch (err) {
      setError(userMessage(err, 'The export could not be created.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <BusyButton variant="secondary" busy={busy} onClick={() => void handleClick()}>
        <Download className="h-4 w-4" aria-hidden="true" />
        Export CSV
      </BusyButton>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
