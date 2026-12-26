import type { D1Database } from '@cloudflare/workers-types/experimental';
import type {
  Account,
  FriendRequestResponse,
  FriendRequestsResponse,
  PublicUser,
} from '@studyquest/shared';
import { ApiError } from '../utils/errors.ts';
import { execute, query, queryFirst } from '../utils/sql.ts';
import { findByUsername } from './userService.ts';

// Every change below is one statement that states its own precondition, so
// simultaneous requests, accepts, declines and account deletions serialise in D1.

interface PublicUserRow {
  username: string;
  display_name: string;
}

function toPublicUser(row: PublicUserRow): PublicUser {
  return { username: row.username, displayName: row.display_name };
}

export async function listFriends(db: D1Database, userId: string): Promise<PublicUser[]> {
  const rows = await query<PublicUserRow>(
    db,
    `SELECT u.username, u.display_name
     FROM friendships f
     JOIN users u ON u.id = CASE f.user_id_a WHEN ? THEN f.user_id_b ELSE f.user_id_a END
     WHERE (f.user_id_a = ? OR f.user_id_b = ?) AND f.status = 'accepted'
     ORDER BY u.username`,
    [userId, userId, userId],
  );
  return rows.map(toPublicUser);
}

export async function listRequests(
  db: D1Database,
  userId: string,
): Promise<FriendRequestsResponse> {
  const rows = await query<PublicUserRow & { outgoing: number }>(
    db,
    `SELECT u.username, u.display_name, f.requester_id = ? AS outgoing
     FROM friendships f
     JOIN users u ON u.id = CASE f.user_id_a WHEN ? THEN f.user_id_b ELSE f.user_id_a END
     WHERE (f.user_id_a = ? OR f.user_id_b = ?) AND f.status = 'pending'
     ORDER BY u.username`,
    [userId, userId, userId, userId],
  );
  return {
    incoming: rows.filter((row) => row.outgoing === 0).map(toPublicUser),
    outgoing: rows.filter((row) => row.outgoing === 1).map(toPublicUser),
  };
}

/** Asks for a friendship, or accepts at once when the other user had already asked. */
export async function sendRequest(
  db: D1Database,
  me: Account,
  username: string,
  nowMs: number,
): Promise<FriendRequestResponse> {
  if (username === me.username) {
    throw new ApiError('VALIDATION_ERROR', {
      fields: { username: 'You cannot send yourself a friend request.' },
    });
  }
  // No row comes back when the other user is unknown or the pair already exists.
  const saved = await queryFirst<Pick<FriendRequestResponse, 'status'>>(
    db,
    `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id, created_at)
     SELECT min(me.id, them.id), max(me.id, them.id), 'pending', me.id, ?
     FROM users me JOIN users them
     WHERE me.id = ? AND them.username = ?
     ON CONFLICT (user_id_a, user_id_b) DO UPDATE SET status = 'accepted'
       WHERE friendships.status = 'pending'
         AND friendships.requester_id <> excluded.requester_id
     RETURNING status`,
    [new Date(nowMs).toISOString(), me.id, username],
  );
  const user = await findByUsername(db, username);
  if (!user) throw new ApiError('NOT_FOUND', { message: 'No user has that username.' });
  if (!saved) {
    throw new ApiError('CONFLICT', {
      message: 'You are already friends or have already sent a request.',
    });
  }
  return { status: saved.status, user };
}

/**
 * Accepts a request that `username` sent to this user. Accepting twice succeeds, so a
 * double click or a retry after a lost response is harmless.
 */
export async function acceptRequest(
  db: D1Database,
  userId: string,
  username: string,
): Promise<FriendRequestResponse> {
  const { meta } = await execute(
    db,
    `UPDATE friendships SET status = 'accepted'
     WHERE (user_id_a = ? OR user_id_b = ?)
       AND requester_id <> ?
       AND requester_id = (SELECT id FROM users WHERE username = ?)`,
    [userId, userId, userId, username],
  );
  const user = meta.changes > 0 ? await findByUsername(db, username) : null;
  if (!user) throw noSuchRequest();
  return { status: 'accepted', user };
}

/** The recipient declines or the sender cancels. An accepted friendship is untouched. */
export async function deleteRequest(
  db: D1Database,
  userId: string,
  username: string,
): Promise<void> {
  if (!(await deletePair(db, userId, username, 'pending'))) throw noSuchRequest();
}

export async function removeFriend(
  db: D1Database,
  userId: string,
  username: string,
): Promise<void> {
  if (!(await deletePair(db, userId, username, 'accepted'))) {
    throw new ApiError('NOT_FOUND', { message: 'That user is not your friend.' });
  }
}

function noSuchRequest(): ApiError {
  return new ApiError('NOT_FOUND', { message: 'There is no such friend request.' });
}

async function deletePair(
  db: D1Database,
  userId: string,
  username: string,
  status: FriendRequestResponse['status'],
): Promise<boolean> {
  const { meta } = await execute(
    db,
    `DELETE FROM friendships
     WHERE status = ?
       AND (user_id_a, user_id_b) IN (
         SELECT min(me.id, them.id), max(me.id, them.id)
         FROM users me JOIN users them
         WHERE me.id = ? AND them.username = ?
       )`,
    [status, userId, username],
  );
  return meta.changes > 0;
}
