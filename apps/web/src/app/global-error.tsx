'use client';

import '@/styles/globals.css';
import { buttonClass } from '@/components/ui/buttonStyles';

/** Replaces the root layout when the layout itself fails, so it relies on nothing. */
export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <title>Something went wrong — StudyQuest</title>
        <main className="mx-auto max-w-md px-4 py-20 text-center">
          <div role="alert">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-foreground sm:text-[1.875rem]">
              StudyQuest stopped working
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Your saved study data is not affected. Reload to start again.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={`${buttonClass()} mt-6`}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
