/**
 * Parameterized D1 query helpers (Requirement 13.4).
 *
 * These are the ONLY functions through which SQL runs in this codebase.
 * No other module may call db.prepare() directly, construct SQL strings
 * via template literals, or concatenate query fragments.
 *
 * All three functions bind params positionally using D1's .bind() API,
 * which prevents SQL injection by design.
 */

/**
 * Run a parameterized SELECT and return all matching rows typed as T[].
 *
 * @param db    - D1Database binding from the Worker Env.
 * @param sql   - SQL string with positional `?` placeholders.
 * @param params - Values bound to the placeholders in order.
 */
export async function query<T>(
  db: D1Database,
  sql: string,
  params: unknown[],
): Promise<T[]> {
  const stmt = db.prepare(sql).bind(...params);
  const result = await stmt.all<T>();
  return result.results;
}

/**
 * Run a parameterized SELECT and return the first row, or null if none.
 */
export async function queryFirst<T>(
  db: D1Database,
  sql: string,
  params: unknown[],
): Promise<T | null> {
  const stmt = db.prepare(sql).bind(...params);
  return stmt.first<T>();
}

/**
 * Run a parameterized INSERT / UPDATE / DELETE statement.
 * Returns the raw D1Result for callers that need meta (last_row_id, changes).
 */
export async function execute(
  db: D1Database,
  sql: string,
  params: unknown[],
): Promise<D1Result> {
  const stmt = db.prepare(sql).bind(...params);
  return stmt.run();
}
