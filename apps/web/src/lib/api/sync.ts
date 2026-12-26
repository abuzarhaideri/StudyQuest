/**
 * Delivers daily summaries from the local queue to the API (Requirements 8.6, 12.8,
 * 15.4). Everything the outside world provides is passed in, so tests can run it
 * with a fake API, clock and timer.
 */
import type {
  Account,
  AccountResponse,
  DailySummary,
  SummaryResponse,
} from '@studyquest/shared';
import { liveQuery } from 'dexie';
import {
  markSynced,
  pendingSummaries,
  recordAttempt,
  refreshSyncQueue,
  syncedTodayCount,
  type StudyQuestDatabase,
} from '../db/index';
import { ApiError } from './errors';
import type { SubmissionLog, SubmissionUsage } from './submissionLog';
import type { Exclusive } from './syncLock';
import { isCurrentDay, nextUtcMidnight, planNext } from './syncPlan';

/** Edits in quick succession are sent as one. */
export const EDIT_DEBOUNCE_MS = 2000;
const BACKOFF_BASE_MS = 5000;
const BACKOFF_MAX_MS = 15 * 60_000;
const OTHER_TAB_RETRY_MS = 5000;
/** Re-plans at least this often, because timers drift while a device sleeps. */
const MAX_TIMER_MS = 6 * 3_600_000;

export interface SyncState {
  phase:
    | 'checking'
    | 'syncing'
    | 'synced'
    /** Held back by the daily budget; continues at `resumeAt`. */
    | 'waiting'
    | 'offline'
    /** The API could not be reached or failed; tries again at `resumeAt`. */
    | 'retrying'
    /** The API's daily limit was reached; continues at `resumeAt`. */
    | 'limited'
    | 'storage-error';
  /** Days that still have to be sent. */
  pending: number;
  /** Days the API refused. They are left alone until they change. */
  rejected: number;
  resumeAt: number | null;
  /** Grows whenever something was delivered, so views know when to reload scores. */
  deliveries: number;
}

export const INITIAL_SYNC_STATE: SyncState = {
  phase: 'checking',
  pending: 0,
  rejected: 0,
  resumeAt: null,
  deliveries: 0,
};

export interface SyncEngineDeps {
  db: StudyQuestDatabase;
  accountId: string;
  api: {
    me: () => Promise<AccountResponse>;
    submitSummary: (summary: DailySummary) => Promise<SummaryResponse>;
  };
  log: SubmissionLog;
  exclusive: Exclusive;
  isOnline: () => boolean;
  onState: (state: SyncState) => void;
  /** The session cookie turned out to belong to this other account. */
  onOtherAccount: (account: Account) => void;
  now?: () => number;
  random?: () => number;
  /** Returns the function that cancels the timer. */
  setTimer?: (callback: () => void, delayMs: number) => () => void;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'stopped' }
  | { kind: 'offline' }
  | { kind: 'waiting'; until: number }
  | { kind: 'limited'; until: number }
  | { kind: 'failed'; retryAfterMs: number }
  | { kind: 'storage-error' };

const summaryKey = ({ day, tz, minutes }: DailySummary) => `${day}|${tz}|${minutes}`;

/** Exponential with jitter: between half of the step and the full step. */
export function backoffDelay(failures: number, random: number): number {
  const step = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1));
  return step / 2 + (step / 2) * random;
}

/** Keeps one account's queue drained from creation until `stop()`. */
export class SyncEngine {
  private readonly deps: Required<SyncEngineDeps>;
  private state = INITIAL_SYNC_STATE;
  private readonly rejected = new Set<string>();
  private cancelTimer: () => void = () => undefined;
  private running = false;
  private runAgain = false;
  private stopped = false;
  private failures = 0;
  private backoffUntil = 0;
  /** Set by the API, so unlike the backoff it also holds after a reconnect. */
  private blockedUntil = 0;

  constructor(deps: SyncEngineDeps) {
    this.deps = {
      now: Date.now,
      random: Math.random,
      setTimer: (callback, delayMs) => {
        const timer = setTimeout(callback, delayMs);
        return () => clearTimeout(timer);
      },
      ...deps,
    };
  }

  /** Asks for a run after `delayMs`; a later request replaces an earlier one. */
  request(delayMs = 0): void {
    if (this.stopped) return;
    if (this.running) {
      this.runAgain = true;
      return;
    }
    const now = this.deps.now();
    this.schedule(Math.max(now + delayMs, this.backoffUntil, this.blockedUntil));
  }

  /** The connection is back, or the user asked: no reason to wait out the backoff. */
  retryNow(): void {
    this.failures = 0;
    this.backoffUntil = 0;
    this.rejected.clear();
    this.request();
  }

  stop(): void {
    this.stopped = true;
    this.cancelTimer();
  }

  private schedule(atMs: number): void {
    this.cancelTimer();
    const delay = Math.max(0, atMs - this.deps.now());
    this.cancelTimer = this.deps.setTimer(
      () => void this.run(),
      Math.min(delay, MAX_TIMER_MS),
    );
  }

  private update(change: Partial<SyncState>): void {
    if (this.stopped) return;
    this.state = { ...this.state, ...change };
    this.deps.onState(this.state);
  }

  private async run(): Promise<void> {
    if (this.stopped || this.running) return;
    this.running = true;
    this.runAgain = false;
    let outcome: Outcome = { kind: 'stopped' };
    let ran = false;
    try {
      ran = await this.deps.exclusive(async () => {
        outcome = await this.drain();
      });
    } catch {
      ran = true;
      // Everything the API can do wrong is handled in drain, so this is IndexedDB.
      outcome = { kind: 'storage-error' };
    }
    this.running = false;
    if (this.stopped) return;
    if (ran) this.settle(outcome);
    else this.schedule(this.deps.now() + OTHER_TAB_RETRY_MS);
    if (this.runAgain) this.request(EDIT_DEBOUNCE_MS);
  }

  private settle(outcome: Outcome): void {
    const now = this.deps.now();
    const failed = outcome.kind === 'failed' || outcome.kind === 'storage-error';
    if (!failed) {
      this.failures = 0;
      this.backoffUntil = 0;
    }
    switch (outcome.kind) {
      case 'stopped':
        return;
      case 'idle':
        return this.update({ phase: 'synced', resumeAt: null });
      case 'offline':
        // The browser announces when the connection is back.
        return this.update({ phase: 'offline', resumeAt: null });
      case 'waiting':
        this.update({ phase: 'waiting', resumeAt: outcome.until });
        return this.schedule(outcome.until);
      case 'limited':
        this.blockedUntil = outcome.until;
        this.update({ phase: 'limited', resumeAt: outcome.until });
        return this.schedule(outcome.until);
      case 'failed':
      case 'storage-error': {
        this.failures += 1;
        this.backoffUntil = now + backoffDelay(this.failures, this.deps.random());
        if (outcome.kind === 'failed') {
          this.blockedUntil = now + outcome.retryAfterMs;
        }
        const resumeAt = Math.max(this.backoffUntil, this.blockedUntil);
        this.update({
          phase: outcome.kind === 'failed' ? 'retrying' : 'storage-error',
          resumeAt,
        });
        return this.schedule(resumeAt);
      }
    }
  }

  /** Sends what may be sent now, one day at a time. */
  private async drain(): Promise<Outcome> {
    const { db, accountId, api, now } = this.deps;
    await refreshSyncQueue(db);
    let accountChecked = false;

    for (;;) {
      if (this.stopped) return { kind: 'stopped' };

      // Read again each time: a day may have been corrected in the meantime.
      const all = await pendingSummaries(db, accountId);
      const pending = all.filter((summary) => !this.rejected.has(summaryKey(summary)));
      this.update({ pending: pending.length, rejected: all.length - pending.length });
      if (pending.length === 0) return { kind: 'idle' };
      if (!this.deps.isOnline()) return { kind: 'offline' };

      const usage = await this.usage();
      if (usage.pausedUntil > now()) return { kind: 'limited', until: usage.pausedUntil };
      const plan = planNext(pending, usage, now());
      if (plan.send === null) {
        return plan.nextAt === null
          ? { kind: 'idle' }
          : { kind: 'waiting', until: plan.nextAt };
      }

      this.update({ phase: 'syncing', resumeAt: null });
      try {
        if (!accountChecked) {
          // Another tab may have switched accounts. Without this check the totals
          // would be recorded as delivered for the wrong one.
          const { user } = await api.me();
          if (user.id !== accountId) {
            this.deps.onOtherAccount(user);
            return { kind: 'stopped' };
          }
          accountChecked = true;
          if (this.stopped) return { kind: 'stopped' };
        }
        if (!(await recordAttempt(db, plan.send.day))) continue;
        await api.submitSummary(plan.send);
      } catch (error) {
        const outcome = this.explain(error, plan.send, usage);
        if (outcome) return outcome;
        continue;
      }
      await markSynced(db, accountId, plan.send);
      this.countSubmission(plan.send, usage);
      this.update({ deliveries: this.state.deliveries + 1 });
    }
  }

  /** Null means: carry on with the other days. */
  private explain(
    error: unknown,
    sent: DailySummary,
    usage: SubmissionUsage,
  ): Outcome | null {
    if (!(error instanceof ApiError)) throw error;
    const { now, log, accountId } = this.deps;
    switch (error.code) {
      case 'INVALID_SUMMARY':
        this.rejected.add(summaryKey(sent));
        return null;
      case 'UNAUTHENTICATED':
        // The client has already reported it; signing in starts a new engine.
        this.stop();
        return { kind: 'stopped' };
      case 'SUBMISSION_LIMIT_EXCEEDED': {
        // Retry-After counts to midnight on the server's clock, ours may be off.
        const until =
          error.retryAfterMs === null
            ? nextUtcMidnight(now())
            : now() + error.retryAfterMs;
        log.write(accountId, now(), { ...usage, pausedUntil: until });
        return { kind: 'limited', until };
      }
      default:
        return { kind: 'failed', retryAfterMs: error.retryAfterMs ?? 0 };
    }
  }

  private async usage(): Promise<SubmissionUsage> {
    const { db, accountId, log, now } = this.deps;
    const logged = log.read(accountId, now());
    // A lower bound that still holds when the log was cleared.
    const delivered = await syncedTodayCount(db, accountId, now());
    return { ...logged, older: Math.max(logged.older, delivered - logged.current) };
  }

  private countSubmission(sent: DailySummary, usage: SubmissionUsage): void {
    const { now, log, accountId } = this.deps;
    log.write(
      accountId,
      now(),
      isCurrentDay(sent, now())
        ? { ...usage, current: usage.current + 1, lastCurrentAt: now() }
        : { ...usage, older: usage.older + 1 },
    );
  }
}

/** Calls back at once and after every change to a study session, in any tab. */
export function watchSessions(db: StudyQuestDatabase, onChange: () => void): () => void {
  // Counting reads no records, yet Dexie re-runs it for edits as well.
  const subscription = liveQuery(() => db.sessions.count()).subscribe({
    next: onChange,
    // Storage failures are reported by StorageGate and by the engine itself.
    error: () => undefined,
  });
  return () => subscription.unsubscribe();
}
