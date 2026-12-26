/**
 * The only module that talks to D1. SQL text must be a constant; every value is
 * passed as a bound `?` parameter (13.4). A source scan test enforces both.
 */
import type {
  D1Database,
  D1PreparedStatement,
  D1Result,
} from '@cloudflare/workers-types/experimental';

export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  params: readonly SqlValue[];
}

function prepare(
  db: D1Database,
  sql: string,
  params: readonly SqlValue[],
): D1PreparedStatement {
  return db.prepare(sql).bind(...params);
}

export async function query<T>(
  db: D1Database,
  sql: string,
  params: readonly SqlValue[],
): Promise<T[]> {
  return (await prepare(db, sql, params).all<T>()).results;
}

export async function queryFirst<T>(
  db: D1Database,
  sql: string,
  params: readonly SqlValue[],
): Promise<T | null> {
  return prepare(db, sql, params).first<T>();
}

/** Runs one write. `result.meta.changes` is the number of affected rows. */
export async function execute(
  db: D1Database,
  sql: string,
  params: readonly SqlValue[],
): Promise<D1Result> {
  return prepare(db, sql, params).run();
}

/** Runs the statements in order as one transaction: all of them apply, or none. */
export async function batch(
  db: D1Database,
  statements: readonly SqlStatement[],
): Promise<D1Result[]> {
  return db.batch(statements.map(({ sql, params }) => prepare(db, sql, params)));
}

/**
 * Whether D1 rejected a write because of a constraint. `detail` is matched against
 * SQLite's text, e.g. ('UNIQUE', 'users.username') or ('CHECK', 'sync_version').
 */
export function isConstraintError(
  error: unknown,
  kind: 'UNIQUE' | 'CHECK' | 'FOREIGN KEY',
  detail = '',
): boolean {
  if (!(error instanceof Error)) return false;
  const marker = `${kind} constraint failed`;
  const start = error.message.indexOf(marker);
  return start !== -1 && error.message.slice(start + marker.length).includes(detail);
}
