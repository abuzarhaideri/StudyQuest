import {
  API_BASE_PATH,
  type ApiErrorBody,
  type ApiErrorCode,
  type CsrfResponse,
} from '@studyquest/shared';
import { ApiError } from './errors';

const DEFAULT_TIMEOUT_MS = 15_000;

const API_CODES: Record<ApiErrorCode, true> = {
  VALIDATION_ERROR: true,
  UNAUTHENTICATED: true,
  INVALID_CREDENTIALS: true,
  USERNAME_TAKEN: true,
  INVALID_JOIN_CODE: true,
  INVALID_SUMMARY: true,
  SUBMISSION_LIMIT_EXCEEDED: true,
  RATE_LIMITED: true,
  CSRF_INVALID: true,
  FORBIDDEN: true,
  NOT_FOUND: true,
  CONFLICT: true,
  SERVICE_UNAVAILABLE: true,
  INTERNAL_ERROR: true,
};

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface ApiClientOptions {
  /**
   * Address of the API: `/` for the app's own origin, or another origin. Empty means
   * that online features are switched off.
   */
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

interface RequestOptions {
  body?: unknown;
  timeoutMs?: number;
}

/**
 * JSON client for the StudyQuest API. Every failure is thrown as an ApiError,
 * including timeouts, lost connections and answers that are not JSON.
 */
export class ApiClient {
  /**
   * Called when a request is refused because the session is gone. Not called for
   * requests that began before the last sign-in or sign-out.
   */
  onUnauthenticated: () => void = () => undefined;

  /** False when no address was given. */
  readonly configured: boolean;

  private readonly baseUrl: string;
  private readonly fetch: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private csrfToken: Promise<string> | null = null;
  private session = 0;

  constructor({ baseUrl, fetch, timeoutMs = DEFAULT_TIMEOUT_MS }: ApiClientOptions) {
    this.configured = baseUrl.trim() !== '';
    this.baseUrl = baseUrl.trim().replace(/\/+$/, '');
    this.fetch = fetch ?? ((...args) => globalThis.fetch(...args));
    this.timeoutMs = timeoutMs;
  }

  /** Changes with every sign-in and sign-out, so that late answers can be told apart. */
  get sessionNumber(): number {
    return this.session;
  }

  sessionChanged(): void {
    this.session += 1;
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('GET', path, options);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, { body });
  }

  patch<T>(path: string, body: unknown): Promise<T> {
    return this.request<T>('PATCH', path, { body });
  }

  delete<T = void>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  private async request<T>(
    method: Method,
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    if (!this.configured) throw new ApiError('NOT_CONFIGURED');
    const session = this.session;
    try {
      return method === 'GET'
        ? await this.send<T>(method, path, options)
        : await this.sendWithCsrf<T>(method, path, options);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'UNAUTHENTICATED' &&
        session === this.session
      ) {
        this.onUnauthenticated();
      }
      throw error;
    }
  }

  /** The token can be outdated, for example after the cookie expired: retry once. */
  private async sendWithCsrf<T>(
    method: Method,
    path: string,
    options: RequestOptions,
  ): Promise<T> {
    const pending = this.getCsrfToken();
    const token = await pending;
    try {
      return await this.send<T>(method, path, options, token);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'CSRF_INVALID') throw error;
      if (this.csrfToken === pending) this.csrfToken = null;
      return this.send<T>(method, path, options, await this.getCsrfToken());
    }
  }

  private getCsrfToken(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const pending = this.send<CsrfResponse>('GET', '/auth/csrf', {}).then(
      (body) => body.csrfToken,
    );
    this.csrfToken = pending;
    pending.catch(() => {
      if (this.csrfToken === pending) this.csrfToken = null;
    });
    return pending;
  }

  private async send<T>(
    method: Method,
    path: string,
    { body, timeoutMs = this.timeoutMs }: RequestOptions,
    csrfToken?: string,
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrfToken !== undefined) headers['X-CSRF-Token'] = csrfToken;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    let text: string;
    try {
      response = await this.fetch(`${this.baseUrl}${API_BASE_PATH}${path}`, {
        method,
        headers,
        credentials: 'include',
        cache: 'no-store',
        signal: controller.signal,
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
      text = await response.text();
    } catch {
      throw new ApiError('NETWORK_ERROR');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) throw toApiError(response, text);
    if (text === '') return undefined as T;
    const parsed = parseJson(text);
    // Some proxies answer 200 with a page of their own.
    if (parsed === undefined) {
      throw new ApiError('SERVICE_UNAVAILABLE', { status: response.status });
    }
    return parsed as T;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isErrorBody(body: unknown): body is ApiErrorBody {
  const error = (body as Partial<ApiErrorBody> | null | undefined)?.error;
  return typeof error?.code === 'string' && Object.hasOwn(API_CODES, error.code);
}

function toApiError(response: Response, text: string): ApiError {
  const { status } = response;
  const retryAfterMs = parseRetryAfter(response.headers.get('Retry-After'), Date.now());
  const body = parseJson(text);
  if (isErrorBody(body)) {
    const { code, message, fields } = body.error;
    return new ApiError(code, { status, serverMessage: message, fields, retryAfterMs });
  }
  // Not from the API itself. A bare 401 or 403 says nothing about the session then.
  if (status === 429) return new ApiError('RATE_LIMITED', { status, retryAfterMs });
  if (status >= 500) return new ApiError('SERVICE_UNAVAILABLE', { status, retryAfterMs });
  return new ApiError('INTERNAL_ERROR', { status, retryAfterMs });
}

/** Seconds or an HTTP date, as milliseconds from now. */
export function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (value === null || value.trim() === '') return null;
  if (/^\s*\d+\s*$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - nowMs);
}
