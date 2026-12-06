/**
 * Typed repository errors (Requirement 15.1: one consistent error model;
 * 3.6: failures surface instead of being swallowed).
 */

export type RepositoryErrorCode =
  | 'VALIDATION'
  | 'DUPLICATE_NAME'
  | 'NOT_FOUND'
  | 'OVERLAP'
  | 'DATABASE';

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

/** Overlapping manual session interval (3.8). */
export class SessionOverlapError extends RepositoryError {
  constructor(public readonly conflictingSessionId: string) {
    super(
      `The new session overlaps an existing session (id: ${conflictingSessionId}).`,
      'OVERLAP',
    );
    this.name = 'SessionOverlapError';
  }
}
