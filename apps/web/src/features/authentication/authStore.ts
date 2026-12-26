/**
 * Who is signed in, kept outside React so it can be tested and so that nothing in
 * the local part of the app has to wait for it (Requirements 1.9, 15.3).
 */
import type { Account, LoginForm, RegisterForm } from '@studyquest/shared';
import type { ApiClient } from '../../lib/api/client';
import type { CloudApi } from '../../lib/api/cloudApi';
import { ApiError } from '../../lib/api/errors';

export type AuthState =
  /** This build has no API address. */
  | { status: 'not-configured' }
  | { status: 'loading' }
  /** `expired` when the session ended by itself rather than by signing out. */
  | { status: 'signed-out'; expired: boolean }
  | { status: 'signed-in'; account: Account }
  /** The API could not be asked, so there may or may not be a session. */
  | { status: 'unknown' };

export type SessionNews = 'signed-in' | 'signed-out';

export class AuthStore {
  private state: AuthState;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly client: Pick<
      ApiClient,
      'configured' | 'sessionNumber' | 'sessionChanged' | 'onUnauthenticated'
    >,
    private readonly api: Pick<
      CloudApi,
      'me' | 'login' | 'register' | 'logout' | 'updateAccount' | 'deleteAccount'
    >,
    /** Tells the other tabs, which share the session cookie. */
    private readonly announce: (news: SessionNews) => void = () => undefined,
  ) {
    this.state = client.configured ? { status: 'loading' } : { status: 'not-configured' };
    client.onUnauthenticated = () => this.sessionLost();
  }

  getState = (): AuthState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Asks the API who is signed in. Never rejects. */
  refresh = async (): Promise<void> => {
    if (!this.client.configured) return;
    const session = this.client.sessionNumber;
    try {
      const { user } = await this.api.me();
      if (session === this.client.sessionNumber) this.accountSeen(user);
    } catch (error) {
      // UNAUTHENTICATED has arrived through onUnauthenticated already. Any other
      // failure says nothing about the session, so a known account is kept.
      const refused = error instanceof ApiError && error.code === 'UNAUTHENTICATED';
      if (!refused && this.state.status === 'loading') this.set({ status: 'unknown' });
    }
  };

  /** The API answered for this account, whatever was assumed before. */
  accountSeen(account: Account): void {
    const { state } = this;
    if (
      state.status === 'signed-in' &&
      state.account.id === account.id &&
      state.account.displayName === account.displayName
    ) {
      return;
    }
    this.set({ status: 'signed-in', account });
  }

  login = async (input: LoginForm): Promise<void> => {
    this.signedIn((await this.api.login(input)).user);
  };

  register = async (input: RegisterForm): Promise<void> => {
    this.signedIn((await this.api.register(input)).user);
  };

  /** Rejects when offline: only the API can clear the HttpOnly cookie. */
  logout = async (): Promise<void> => {
    await this.api.logout();
    this.signedOut();
  };

  updateDisplayName = async (displayName: string): Promise<void> => {
    const session = this.client.sessionNumber;
    const { user } = await this.api.updateAccount({ displayName });
    if (session === this.client.sessionNumber) this.accountSeen(user);
  };

  deleteAccount = async (): Promise<void> => {
    await this.api.deleteAccount();
    this.signedOut();
  };

  heardFromOtherTab = (news: SessionNews): void => {
    if (!this.client.configured) return;
    this.client.sessionChanged();
    if (news === 'signed-out') this.set({ status: 'signed-out', expired: false });
    else void this.refresh();
  };

  private signedIn(account: Account): void {
    this.client.sessionChanged();
    this.set({ status: 'signed-in', account });
    this.announce('signed-in');
  }

  private signedOut(): void {
    this.client.sessionChanged();
    this.set({ status: 'signed-out', expired: false });
    this.announce('signed-out');
  }

  private sessionLost(): void {
    if (this.state.status === 'signed-out') return;
    this.set({ status: 'signed-out', expired: this.state.status === 'signed-in' });
  }

  private set(state: AuthState): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}
