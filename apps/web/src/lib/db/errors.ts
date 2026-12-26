/**
 * Typed repository errors (Requirement 15.1: one consistent error model;
 * 3.6: failures surface instead of being swallowed).
 */

export type RepositoryErrorCode =
  'VALIDATION' | 'DUPLICATE_NAME' | 'NOT_FOUND' | 'OVERLAP' | 'DATABASE';

export class RepositoryError extends Error {
  constructor(
    message: string,
    public readonly code: RepositoryErrorCode,
  ) {
    super(message);
    this.name = 'RepositoryError';
  }
}

/** Duplicate subject/topic name (4.2, design: unique-name rejection). */
export class DuplicateNameError extends RepositoryError {
  constructor(kind: 'subject' | 'topic', name: string, subjectName?: string) {
    super(
      subjectName
        ? `A topic named "${name}" already exists in subject "${subjectName}".`
        : `A ${kind} named "${name}" already exists.`,
      'DUPLICATE_NAME',
    );
    this.name = 'DuplicateNameError';
  }
}

/** Overlapping session interval (3.8); the message names the conflicting session. */
export class SessionOverlapError extends RepositoryError {
  constructor(
    public readonly conflictingSessionId: string,
    conflictLabel: string,
  ) {
    super(`This overlaps an existing session: ${conflictLabel}.`, 'OVERLAP');
    this.name = 'SessionOverlapError';
  }
}

function errorNames(err: unknown): string[] {
  const names: string[] = [];
  let current: unknown = err;
  // Dexie wraps the browser's DOMException in `inner`.
  for (let depth = 0; depth < 4 && current instanceof Object; depth++) {
    const { name, inner } = current as { name?: unknown; inner?: unknown };
    if (typeof name === 'string') names.push(name);
    current = inner;
  }
  return names;
}

const UNAVAILABLE = [
  'MissingAPIError',
  'OpenFailedError',
  'DatabaseClosedError',
  'InvalidStateError',
  'VersionError',
  'UnknownError',
];

/**
 * Text for the user: repository messages are already readable, storage
 * failures get recovery guidance (15.5), anything else gets `fallback`.
 */
export function userMessage(err: unknown, fallback: string): string {
  if (err instanceof RepositoryError) return err.message;
  const names = errorNames(err);
  if (names.includes('QuotaExceededError')) {
    return `${fallback} Your device is out of storage space. Everything saved earlier is still here; free up some space and try again.`;
  }
  if (names.some((name) => UNAVAILABLE.includes(name))) {
    return `${fallback} StudyQuest could not open its storage in this browser. Close other StudyQuest tabs, reload the page, and check that you are not in a private window that blocks storage.`;
  }
  return `${fallback} Please try again.`;
}
