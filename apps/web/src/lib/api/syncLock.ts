/** Runs `task` unless another tab is at it; resolves to whether it ran. */
export type Exclusive = (task: () => Promise<void>) => Promise<boolean>;

const NAME = 'studyquest.sync-lock';
/** Longer than one round of sending normally takes, short enough to outlive a crash. */
const LEASE_MS = 60_000;
const SETTLE_MS = 50;

/**
 * One tab at a time. Web Locks waits for its turn; the fallback, a lease in
 * localStorage, reports "not run" instead. The lease is not airtight, which is fine:
 * the API treats a summary sent twice as one.
 */
export const runExclusive: Exclusive = async (task) => {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    await navigator.locks.request(NAME, task);
    return true;
  }
  return runWithLease(() => window.localStorage, task);
};

interface Lease {
  owner: string;
  until: number;
}

export async function runWithLease(
  getStorage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  task: () => Promise<void>,
): Promise<boolean> {
  const owner = `${Date.now()}-${Math.random()}`;
  let storage: ReturnType<typeof getStorage>;
  try {
    storage = getStorage();
    const holder = readLease(storage);
    if (holder && holder.until > Date.now()) return false;
    const lease: Lease = { owner, until: Date.now() + LEASE_MS };
    storage.setItem(NAME, JSON.stringify(lease));
  } catch {
    // Without storage the tabs cannot coordinate.
    await task();
    return true;
  }

  // Two tabs may both have found it free; the last one to write keeps it.
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
  if (readLease(storage)?.owner !== owner) return false;
  try {
    await task();
    return true;
  } finally {
    if (readLease(storage)?.owner === owner) storage.removeItem(NAME);
  }
}

function readLease(storage: Pick<Storage, 'getItem'>): Lease | null {
  try {
    const lease = JSON.parse(storage.getItem(NAME) ?? 'null') as Partial<Lease> | null;
    return typeof lease?.owner === 'string' && typeof lease.until === 'number'
      ? (lease as Lease)
      : null;
  } catch {
    return null;
  }
}
