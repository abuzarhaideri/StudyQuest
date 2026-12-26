/** Runs in demo.html: puts the persona's records into this address's own storage. */
import { ApiClient } from '@/lib/api/client';
import { createCloudApi } from '@/lib/api/cloudApi';
import { apiErrorMessage, ApiError } from '@/lib/api/errors';
import { computePasswordKey } from '@/lib/api/passwordKey';
import { computeSyncEntries } from '@/lib/calculations/syncSummary';
import { getDb, type SyncQueueRecord } from '@/lib/db';
import { dayEndUtcMs, type DailySummary } from '@studyquest/shared';
import { createPersona, PERSONA } from './persona';

async function prepareDemo(): Promise<void> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const nowMs = await resetServer(tz);
  const api = createCloudApi(
    new ApiClient({ baseUrl: '/' }),
    async (username, password) => computePasswordKey(username, password),
  );
  const { user } = await api.login(PERSONA);
  await removeAppCopies();
  localStorage.clear();
  sessionStorage.clear();
  await storeRecords(user.id, nowMs, tz);
  location.replace('/');
}

/** Returns the time the server's data was made for: the browser's has to match it. */
async function resetServer(tz: string): Promise<number> {
  const response = await fetch('/v1/demo/reset', {
    method: 'POST',
    body: JSON.stringify({ tz }),
  });
  if (!response.ok) throw new Error('The demo data could not be created.');
  const { nowMs } = (await response.json()) as { nowMs: number };
  return nowMs;
}

/** An earlier demo may have left an older version of the app behind. */
async function removeAppCopies(): Promise<void> {
  const workers = (await navigator.serviceWorker?.getRegistrations()) ?? [];
  await Promise.all(workers.map((worker) => worker.unregister()));
  await Promise.all((await caches.keys()).map((name) => caches.delete(name)));
}

async function storeRecords(accountId: string, nowMs: number, tz: string): Promise<void> {
  const db = getDb();
  const { subjects, topics, sessions, exams } = createPersona(nowMs, tz);
  const queue = computeSyncEntries(sessions).map((day) =>
    asDelivered(day, accountId, nowMs),
  );
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
    await db.subjects.bulkAdd(subjects);
    await db.topics.bulkAdd(topics);
    await db.sessions.bulkAdd(sessions);
    await db.exams.bulkAdd(exams);
    await db.syncQueue.bulkAdd(queue);
  });
}

function asDelivered(
  { day, tz, minutes }: DailySummary,
  accountId: string,
  nowMs: number,
): SyncQueueRecord {
  return {
    id: day,
    dayLocal: day,
    tz,
    minutes,
    status: 'synced',
    // Not all of them now: the app counts today's deliveries towards a daily limit.
    syncedAt: new Date(Math.min(dayEndUtcMs(day, tz), nowMs)).toISOString(),
    syncedAccountId: accountId,
    attempts: 1,
  };
}

// One tab after the other: each empties and refills the same data.
navigator.locks.request('prepare-demo', prepareDemo).catch((error: unknown) => {
  console.error(error);
  const reason =
    error instanceof ApiError
      ? apiErrorMessage(error)
      : error instanceof Error
        ? error.message
        : String(error);
  const status = document.getElementById('status');
  if (status) {
    status.setAttribute('role', 'alert');
    status.textContent = `The demo could not be prepared. ${reason} If reloading this page does not help, stop the demo with Ctrl+C and run npm run demo again.`;
  }
});
