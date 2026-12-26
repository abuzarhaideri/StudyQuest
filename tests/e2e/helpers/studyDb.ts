import type { Page } from '@playwright/test';

/**
 * Direct access to the app's IndexedDB, to check what was really stored and to
 * prepare states the UI cannot create. The app must have opened it first.
 */

export async function readStore<T = Record<string, unknown>>(
  page: Page,
  store: string,
): Promise<T[]> {
  return page.evaluate(
    (name) =>
      new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open('StudyQuest');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result.transaction(name).objectStore(name).getAll();
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result);
          };
        };
      }),
    store,
  ) as Promise<T[]>;
}

export async function putRecord(
  page: Page,
  store: string,
  record: Record<string, unknown>,
): Promise<void> {
  await page.evaluate(
    ([name, value]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('StudyQuest');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction(name, 'readwrite');
          tx.objectStore(name).put(value);
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    [store, record] as const,
  );
}

let counter = 0;

/** A complete stored session; `startedAtUtc` must match `dayLocal` in UTC. */
export function sessionRecord(overrides: Record<string, unknown>) {
  const startedAtUtc = String(overrides.startedAtUtc ?? '2024-06-10T09:00:00.000Z');
  return {
    id: `seeded-${++counter}`,
    startedAtUtc,
    durationMin: 60,
    subjectId: null,
    topicId: null,
    subjectNameSnapshot: null,
    topicNameSnapshot: null,
    note: null,
    tz: 'UTC',
    dayLocal: startedAtUtc.slice(0, 10),
    source: 'manual',
    createdAt: startedAtUtc,
    ...overrides,
  };
}

/** Stores a subject with topics and returns their ids. */
export async function seedSubject(
  page: Page,
  name: string,
  topics: string[] = [],
): Promise<{ subjectId: string; topicIds: string[] }> {
  const createdAt = '2024-01-01T00:00:00.000Z';
  const subjectId = `subject-${++counter}`;
  await putRecord(page, 'subjects', { id: subjectId, name, color: null, createdAt });
  const topicIds: string[] = [];
  for (const [index, topic] of topics.entries()) {
    const id = `topic-${++counter}`;
    topicIds.push(id);
    await putRecord(page, 'topics', {
      id,
      subjectId,
      name: topic,
      note: null,
      checkpoints: {
        earlyBird: false,
        intermediate: false,
        revisionDone: false,
        pro: false,
      },
      // One after the other, as they are when typed in.
      createdAt: new Date(Date.parse(createdAt) + index).toISOString(),
    });
  }
  return { subjectId, topicIds };
}
