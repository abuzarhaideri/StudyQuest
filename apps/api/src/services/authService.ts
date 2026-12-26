import type { D1Database } from '@cloudflare/workers-types/experimental';
import type { Account, LoginRequest, RegisterRequest } from '@studyquest/shared';
import { SESSION_TTL_MS } from '../utils/cookies.ts';
import {
  hashPasswordKey,
  newId,
  randomToken,
  sha256Hex,
  verifyPasswordKey,
} from '../utils/crypto.ts';
import { ApiError } from '../utils/errors.ts';
import {
  batch,
  execute,
  isConstraintError,
  queryFirst,
  type SqlStatement,
} from '../utils/sql.ts';

/** An active session is extended at most this often, to avoid a write per request. */
const RENEW_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface SignedIn {
  user: Account;
  /** The raw cookie value. Only its hash is stored. */
  token: string;
}

interface AccountRow {
  id: string;
  username: string;
  display_name: string;
}

function expiryFrom(nowMs: number): string {
  return new Date(nowMs + SESSION_TTL_MS).toISOString();
}

export function newSession(
  userId: string,
  nowMs: number,
): { token: string; insert: SqlStatement } {
  const token = randomToken();
  return {
    token,
    insert: {
      sql: `INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at)
            VALUES (?, ?, ?, ?, ?)`,
      params: [
        newId(),
        userId,
        sha256Hex(token),
        expiryFrom(nowMs),
        new Date(nowMs).toISOString(),
      ],
    },
  };
}

export async function register(
  db: D1Database,
  passwordSecret: string,
  input: RegisterRequest,
  nowMs: number,
): Promise<SignedIn> {
  const user: Account = {
    id: newId(),
    username: input.username,
    displayName: input.displayName,
  };
  const passwordHash = hashPasswordKey(passwordSecret, user.id, input.passwordKey);
  const { token, insert } = newSession(user.id, nowMs);
  try {
    await batch(db, [
      {
        sql: `INSERT INTO users (id, username, display_name, password_hash, created_at)
              VALUES (?, ?, ?, ?, ?)`,
        params: [
          user.id,
          user.username,
          user.displayName,
          passwordHash,
          new Date(nowMs).toISOString(),
        ],
      },
      insert,
    ]);
  } catch (error) {
    // The constraint decides, not a prior SELECT, so simultaneous sign-ups are safe.
    if (isConstraintError(error, 'UNIQUE', 'users.username')) {
      throw new ApiError('USERNAME_TAKEN', {
        fields: { username: 'That username is already taken.' },
      });
    }
    throw error;
  }
  return { user, token };
}

export async function login(
  db: D1Database,
  passwordSecret: string,
  input: LoginRequest,
  nowMs: number,
): Promise<SignedIn> {
  const row = await queryFirst<AccountRow & { password_hash: string }>(
    db,
    'SELECT id, username, display_name, password_hash FROM users WHERE username = ?',
    [input.username],
  );
  if (
    !row ||
    !verifyPasswordKey(passwordSecret, row.id, input.passwordKey, row.password_hash)
  ) {
    throw new ApiError('INVALID_CREDENTIALS');
  }

  const { token, insert } = newSession(row.id, nowMs);
  await batch(db, [
    {
      sql: 'DELETE FROM auth_sessions WHERE expires_at <= ?',
      params: [new Date(nowMs).toISOString()],
    },
    insert,
  ]);
  return {
    user: { id: row.id, username: row.username, displayName: row.display_name },
    token,
  };
}

export async function logout(db: D1Database, token: string): Promise<void> {
  await execute(db, 'DELETE FROM auth_sessions WHERE token_hash = ?', [sha256Hex(token)]);
}

export async function resolveSession(
  db: D1Database,
  token: string,
  nowMs: number,
): Promise<{ user: Account; renewed: boolean } | null> {
  const tokenHash = sha256Hex(token);
  const row = await queryFirst<AccountRow & { expires_at: string }>(
    db,
    `SELECT users.id, users.username, users.display_name, auth_sessions.expires_at
     FROM auth_sessions JOIN users ON users.id = auth_sessions.user_id
     WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ?`,
    [tokenHash, new Date(nowMs).toISOString()],
  );
  if (!row) return null;

  const renewed =
    Date.parse(row.expires_at) - nowMs <= SESSION_TTL_MS - RENEW_INTERVAL_MS;
  if (renewed) {
    await execute(db, 'UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ?', [
      expiryFrom(nowMs),
      tokenHash,
    ]);
  }
  return {
    user: { id: row.id, username: row.username, displayName: row.display_name },
    renewed,
  };
}
