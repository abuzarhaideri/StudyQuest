import { randomBytes } from 'node:crypto';
import type { D1Database } from '@cloudflare/workers-types/experimental';
import type { Account, Group, GroupDetailResponse } from '@studyquest/shared';
import { ApiError } from '../utils/errors.ts';
import { newId } from '../utils/crypto.ts';
import { batch, execute, isConstraintError, query, queryFirst } from '../utils/sql.ts';

const JOIN_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const JOIN_CODE_LENGTH = 10;
const JOIN_CODE_ATTEMPTS = 5;

/** 50 random bits. 256 is a multiple of 32, so the modulo introduces no bias. */
function newJoinCode(): string {
  return Array.from(randomBytes(JOIN_CODE_LENGTH), (byte) =>
    JOIN_CODE_ALPHABET.charAt(byte % JOIN_CODE_ALPHABET.length),
  ).join('');
}

/** Runs a write that stores a new code, again with another code if that one is in use. */
async function withNewJoinCode<T>(write: (joinCode: string) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await write(newJoinCode());
    } catch (error) {
      const taken = isConstraintError(error, 'UNIQUE', 'groups.join_code');
      if (!taken || attempt === JOIN_CODE_ATTEMPTS) throw error;
    }
  }
}

interface GroupRow {
  id: string;
  name: string;
  join_code: string;
  is_owner: number;
}

function toGroup(row: GroupRow, memberCount: number): Group {
  const isOwner = row.is_owner === 1;
  return {
    id: row.id,
    name: row.name,
    isOwner,
    memberCount,
    ...(isOwner && { joinCode: row.join_code }),
  };
}

export async function listGroups(db: D1Database, userId: string): Promise<Group[]> {
  const rows = await query<GroupRow & { member_count: number }>(
    db,
    `SELECT g.id, g.name, g.join_code, g.owner_id = ? AS is_owner,
            (SELECT COUNT(*) FROM group_memberships c WHERE c.group_id = g.id)
              AS member_count
     FROM group_memberships m
     JOIN groups g ON g.id = m.group_id
     WHERE m.user_id = ?
     ORDER BY g.name COLLATE NOCASE, g.id`,
    [userId, userId],
  );
  return rows.map((row) => toGroup(row, row.member_count));
}

/** Null when the group does not exist or the user is not in it: callers cannot tell. */
async function findGroup(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<GroupDetailResponse | null> {
  const rows = await query<
    GroupRow & { username: string; display_name: string; member_is_owner: number }
  >(
    db,
    `SELECT g.id, g.name, g.join_code, g.owner_id = ? AS is_owner,
            u.username, u.display_name, g.owner_id = u.id AS member_is_owner
     FROM groups g
     JOIN group_memberships m ON m.group_id = g.id
     JOIN users u ON u.id = m.user_id
     WHERE g.id = ?
       AND EXISTS (
         SELECT 1 FROM group_memberships mine
         WHERE mine.group_id = g.id AND mine.user_id = ?
       )
     ORDER BY member_is_owner DESC, u.username`,
    [userId, groupId, userId],
  );
  const [first] = rows;
  if (!first) return null;
  return {
    group: toGroup(first, rows.length),
    members: rows.map((row) => ({
      username: row.username,
      displayName: row.display_name,
      isOwner: row.member_is_owner === 1,
    })),
  };
}

export async function getGroup(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<GroupDetailResponse> {
  const detail = await findGroup(db, userId, groupId);
  if (!detail) throw groupNotFound();
  return detail;
}

export async function createGroup(
  db: D1Database,
  userId: string,
  name: string,
  nowMs: number,
): Promise<GroupDetailResponse> {
  const id = newId();
  const createdAt = new Date(nowMs).toISOString();
  await withNewJoinCode((joinCode) =>
    batch(db, [
      {
        sql: `INSERT INTO groups (id, name, join_code, owner_id, created_at)
              SELECT ?, ?, ?, id, ? FROM users WHERE id = ?`,
        params: [id, name, joinCode, createdAt, userId],
      },
      {
        sql: `INSERT INTO group_memberships (group_id, user_id, joined_at)
              SELECT id, owner_id, created_at FROM groups WHERE id = ?`,
        params: [id],
      },
    ]),
  );
  const detail = await findGroup(db, userId, id);
  // Only possible when the account was deleted while this request was running.
  if (!detail) throw new ApiError('UNAUTHENTICATED');
  return detail;
}

/** Joining again returns the group unchanged. */
export async function joinGroup(
  db: D1Database,
  userId: string,
  joinCode: string,
  nowMs: number,
): Promise<GroupDetailResponse> {
  // The update changes nothing; it makes RETURNING report an existing membership too.
  const joined = await queryFirst<{ group_id: string }>(
    db,
    `INSERT INTO group_memberships (group_id, user_id, joined_at)
     SELECT g.id, u.id, ?
     FROM groups g JOIN users u
     WHERE g.join_code = ? AND u.id = ?
     ON CONFLICT (group_id, user_id) DO UPDATE SET joined_at = joined_at
     RETURNING group_id`,
    [new Date(nowMs).toISOString(), joinCode, userId],
  );
  const detail = joined && (await findGroup(db, userId, joined.group_id));
  if (!detail) throw new ApiError('INVALID_JOIN_CODE');
  return detail;
}

/** Replaces the join code, which revokes the old one. Owner only. */
export async function rotateJoinCode(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<GroupDetailResponse> {
  await requireOwner(db, userId, groupId);
  await withNewJoinCode((joinCode) =>
    execute(db, 'UPDATE groups SET join_code = ? WHERE id = ?', [joinCode, groupId]),
  );
  return getGroup(db, userId, groupId);
}

export async function deleteGroup(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<void> {
  await requireOwner(db, userId, groupId);
  await execute(db, 'DELETE FROM groups WHERE id = ?', [groupId]);
}

/** The owner removes someone, or a member leaves. */
export async function removeMember(
  db: D1Database,
  me: Account,
  groupId: string,
  username: string,
): Promise<void> {
  const role = await requireRole(db, me.id, groupId);
  const removed =
    role === 'owner'
      ? await expelMember(db, me, groupId, username)
      : await leaveGroup(db, me, groupId, username);
  if (!removed) {
    throw new ApiError('NOT_FOUND', { message: 'That user is not in this group.' });
  }
}

async function leaveGroup(
  db: D1Database,
  me: Account,
  groupId: string,
  username: string,
): Promise<boolean> {
  if (username !== me.username) throw ownerOnly();
  const { meta } = await execute(
    db,
    'DELETE FROM group_memberships WHERE group_id = ? AND user_id = ?',
    [groupId, me.id],
  );
  return meta.changes > 0;
}

/**
 * Rotates the join code in the same transaction, because the removed member knows the
 * old one and could otherwise rejoin at once.
 */
async function expelMember(
  db: D1Database,
  me: Account,
  groupId: string,
  username: string,
): Promise<boolean> {
  if (username === me.username) {
    throw new ApiError('CONFLICT', {
      message: 'The owner cannot leave the group. Delete the group instead.',
    });
  }
  const results = await withNewJoinCode((joinCode) =>
    batch(db, [
      {
        sql: `UPDATE groups SET join_code = ?
              WHERE id = ? AND EXISTS (
                SELECT 1 FROM group_memberships m JOIN users u ON u.id = m.user_id
                WHERE m.group_id = groups.id AND u.username = ?
              )`,
        params: [joinCode, groupId, username],
      },
      {
        sql: `DELETE FROM group_memberships
              WHERE group_id = ? AND user_id = (SELECT id FROM users WHERE username = ?)`,
        params: [groupId, username],
      },
    ]),
  );
  return (results[1]?.meta.changes ?? 0) > 0;
}

// ─── Authorization ───────────────────────────────────────────────────────────

function groupNotFound(): ApiError {
  return new ApiError('NOT_FOUND', { message: 'Group not found.' });
}

function ownerOnly(): ApiError {
  return new ApiError('FORBIDDEN', { message: 'Only the group owner can do that.' });
}

/** Ownership never moves, so a role read here stays valid until the member leaves. */
async function requireRole(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<'owner' | 'member'> {
  const row = await queryFirst<{ is_owner: number }>(
    db,
    `SELECT g.owner_id = m.user_id AS is_owner
     FROM group_memberships m
     JOIN groups g ON g.id = m.group_id
     WHERE m.group_id = ? AND m.user_id = ?`,
    [groupId, userId],
  );
  if (!row) throw groupNotFound();
  return row.is_owner === 1 ? 'owner' : 'member';
}

async function requireOwner(
  db: D1Database,
  userId: string,
  groupId: string,
): Promise<void> {
  if ((await requireRole(db, userId, groupId)) !== 'owner') throw ownerOnly();
}
