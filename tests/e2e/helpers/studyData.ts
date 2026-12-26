import { expect, type Page } from '@playwright/test';

export const TIMEZONE = 'America/New_York';
/** Wednesday, March 11, 2026, 15:00 in New York; clocks went forward three days before. */
export const NOW = new Date('2026-03-11T19:00:00Z');

export interface StudyRecords {
  subjects?: object[];
  topics?: object[];
  sessions?: object[];
  exams?: object[];
  preferences?: object[];
}

const createdAt = '2026-01-01T00:00:00.000Z';
let nextId = 0;

/** A session starting at a UTC time, recorded in New York. */
export function session(startUtc: string, durationMin: number, more: object = {}) {
  const startedAtUtc = new Date(startUtc).toISOString();
  return {
    id: `session-${++nextId}`,
    startedAtUtc,
    durationMin,
    subjectId: null,
    topicId: null,
    subjectNameSnapshot: null,
    topicNameSnapshot: null,
    note: null,
    tz: TIMEZONE,
    dayLocal: new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE }).format(
      new Date(startedAtUtc),
    ),
    source: 'manual',
    createdAt: startedAtUtc,
    ...more,
  };
}

/** Settings with a chosen theme. Without any, the app is dark. */
export function preferences(theme: 'light' | 'dark' | 'system') {
  return [{ id: 'prefs', theme, defaultTimerMin: 30, timezoneOverride: null }];
}

export function subject(id: string, name: string) {
  return { id, name, color: null, createdAt };
}

export function topic(id: string, subjectId: string, name: string, done: string[] = []) {
  return {
    id,
    subjectId,
    name,
    note: null,
    checkpoints: {
      earlyBird: done.includes('earlyBird'),
      intermediate: done.includes('intermediate'),
      revisionDone: done.includes('revisionDone'),
      pro: done.includes('pro'),
    },
    createdAt,
  };
}

export function exam(title: string, examDateLocal: string, more: object = {}) {
  return {
    id: `exam-${++nextId}`,
    title,
    examDateLocal,
    subjectId: null,
    subjectNameSnapshot: null,
    note: null,
    createdAt,
    ...more,
  };
}

/** Writes records into the database that the app has already created. */
export async function store(page: Page, records: StudyRecords): Promise<void> {
  await page.evaluate(async (data) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('StudyQuest');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const entries = Object.entries(data);
    const transaction = db.transaction(
      entries.map(([name]) => name),
      'readwrite',
    );
    for (const [name, items] of entries) {
      for (const item of items ?? []) transaction.objectStore(name).put(item);
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, records);
}

/** Opens `path` with the given records in an otherwise empty database. */
export async function openWith(
  page: Page,
  path: string,
  records: StudyRecords,
): Promise<void> {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'No study sessions yet' }),
  ).toBeVisible();
  await store(page, records);
  await page.goto(path);
}
