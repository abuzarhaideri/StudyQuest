import { ShieldCheck } from 'lucide-react';
import { CARD } from '@/components/ui/Card';

/** What an account sends and shows, stated before anyone creates one (14.3, 14.5). */
export function SharedDataNote() {
  return (
    <section
      aria-labelledby="shared-data-heading"
      className={`p-5 text-sm text-muted-foreground ${CARD}`}
    >
      <h2
        id="shared-data-heading"
        className="flex items-center gap-2 text-sm font-semibold text-foreground"
      >
        <ShieldCheck className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        What is shared when you are signed in
      </h2>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        <li>
          <strong className="font-medium text-foreground">Sent to the server:</strong> for
          each day you studied, the date, your timezone and the total minutes. This
          includes days already on this device.
        </li>
        <li>
          <strong className="font-medium text-foreground">Visible to other users:</strong>{' '}
          your display name, username, XP, current streak and the hours you studied this
          month.
        </li>
        <li>
          <strong className="font-medium text-foreground">
            Never leaves this device:
          </strong>{' '}
          sessions, subjects, topics, notes and exams.
        </li>
      </ul>
    </section>
  );
}
