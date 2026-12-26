import type { D1Database } from '@cloudflare/workers-types/experimental';
import type { PublicUser } from '@studyquest/shared';
import { execute, queryFirst } from '../utils/sql.ts';

export async function updateDisplayName(
  db: D1Database,
  userId: string,
  displayName: string,
): Promise<void> {
  await execute(db, 'UPDATE users SET display_name = ? WHERE id = ?', [
    displayName,
    userId,
  ]);
}

/**
 * Removes the account at once. Sessions, friendships, memberships, summaries, XP and
 * owned groups (with everyone's membership in them) go with it through the foreign
 * keys, which D1 always enforces (1.10, 14.6).
 */
export async function deleteAccount(db: D1Database, userId: string): Promise<void> {
  await execute(db, 'DELETE FROM users WHERE id = ?', [userId]);
}

export async function findByUsername(
  db: D1Database,
  username: string,
): Promise<PublicUser | null> {
  const row = await queryFirst<{ username: string; display_name: string }>(
    db,
    'SELECT username, display_name FROM users WHERE username = ?',
    [username],
  );
  return row && { username: row.username, displayName: row.display_name };
}
