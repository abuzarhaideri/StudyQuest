/**
 * How many summaries this device sent for an account during the current UTC day.
 * The queue in IndexedDB only knows the last delivery of each day, not how often a
 * day was sent. Kept in localStorage so that it survives reloads and all tabs
 * agree; the API's own limit still has the last word.
 */
const KEY = 'studyquest.sync';

export interface SubmissionUsage {
  /** Submissions for days that were already over. */
  older: number;
  /** Submissions for the day still in progress. */
  current: number;
  lastCurrentAt: number | null;
  /** Set when the API said to stop for the day; 0 otherwise. */
  pausedUntil: number;
}

export interface SubmissionLog {
  read(accountId: string, nowMs: number): SubmissionUsage;
  write(accountId: string, nowMs: number, usage: SubmissionUsage): void;
  clear(): void;
}

interface StoredUsage extends SubmissionUsage {
  accountId: string;
  utcDay: string;
}

const NOTHING_SENT: SubmissionUsage = {
  older: 0,
  current: 0,
  lastCurrentAt: null,
  pausedUntil: 0,
};

const isCount = (value: unknown) => typeof value === 'number' && value >= 0;

function parse(text: string | null): StoredUsage | null {
  if (text === null) return null;
  try {
    const stored = JSON.parse(text) as Partial<StoredUsage> | null;
    const valid =
      isCount(stored?.older) &&
      isCount(stored?.current) &&
      isCount(stored?.pausedUntil) &&
      (stored?.lastCurrentAt === null || isCount(stored?.lastCurrentAt));
    return valid ? (stored as StoredUsage) : null;
  } catch {
    return null;
  }
}

const utcDayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `getStorage` may throw: browsers can block storage entirely. */
export function createSubmissionLog(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): SubmissionLog {
  let memory: StoredUsage | null = null;

  function load(): StoredUsage | null {
    try {
      return parse(getStorage().getItem(KEY)) ?? memory;
    } catch {
      return memory;
    }
  }

  return {
    read(accountId, nowMs) {
      const stored = load();
      if (stored?.accountId !== accountId) return NOTHING_SENT;
      const { older, current, lastCurrentAt, pausedUntil } = stored;
      return stored.utcDay === utcDayOf(nowMs)
        ? { older, current, lastCurrentAt, pausedUntil }
        : { ...NOTHING_SENT, pausedUntil };
    },
    write(accountId, nowMs, usage) {
      memory = { accountId, utcDay: utcDayOf(nowMs), ...usage };
      try {
        getStorage().setItem(KEY, JSON.stringify(memory));
      } catch {
        // The copy in memory still paces this tab.
      }
    },
    clear() {
      memory = null;
      try {
        getStorage().removeItem(KEY);
      } catch {
        // Nothing can have been stored then.
      }
    },
  };
}
