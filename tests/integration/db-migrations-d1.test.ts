/**
 * D1 SQL migration tests.
 *
 * Uses better-sqlite3 (same SQLite engine as Cloudflare D1) to execute
 * the migration files in an in-memory database and verify:
 *
 *   - All expected tables are created.
 *   - `daily_summaries` has no `xp` or `streak` column (privacy boundary).
 *   - `xp_ledger` UNIQUE(user_id, day, kind) rejects duplicate entries.
 *   - `friendships` CHECK(user_id_a < user_id_b) rejects reversed pairs.
 *   - Cascade: deleting a user removes their owned groups.
 *   - Cascade: deleting a user removes their auth_sessions.
 *   - Cascade: deleting a group removes group_memberships rows.
 *   - `users.sync_version` CHECK rejects a stale write and rolls back its transaction.
 *
 * Requirements: 14.2, 1.10, 8.9, 9.6.
 * Design: §3.2 Cloudflare D1.
 */

import Database from 'better-sqlite3';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Path to migration files relative to the workspace root.
const MIGRATIONS_DIR = join(
  new URL('../../database/migrations', import.meta.url).pathname,
);

function applyMigrations(db: Database.Database): void {
  // Enable FK enforcement (SQLite has FKs off by default).
  db.pragma('foreign_keys = ON');
  for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
    db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf-8'));
  }
}

let db: Database.Database;

beforeEach(() => {
  db = new Database(':memory:');
  applyMigrations(db);
});

afterEach(() => {
  db.close();
});

// ─── Table presence ───────────────────────────────────────────────────────────

describe('migration creates all expected tables', () => {
  it('creates exactly the permitted D1 tables (Requirement 14.2)', () => {
    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as { name: string }[];
    const tableNames = rows.map((r) => r.name);

    expect(tableNames).toEqual([
      'auth_sessions',
      'daily_summaries',
      'friendships',
      'group_memberships',
      'groups',
      'users',
      'xp_ledger',
    ]);
  });
});

// ─── Privacy boundary ─────────────────────────────────────────────────────────

describe('daily_summaries privacy boundary (Requirement 14.2, 14.7)', () => {
  it('has no xp column', () => {
    const cols = db.prepare('PRAGMA table_info(daily_summaries)').all() as {
      name: string;
    }[];
    const colNames = cols.map((c) => c.name);
    expect(colNames).not.toContain('xp');
  });

  it('has no streak column', () => {
    const cols = db.prepare('PRAGMA table_info(daily_summaries)').all() as {
      name: string;
    }[];
    const colNames = cols.map((c) => c.name);
    expect(colNames).not.toContain('streak');
  });

  it('contains only the approved columns', () => {
    const cols = db.prepare('PRAGMA table_info(daily_summaries)').all() as {
      name: string;
    }[];
    const colNames = cols.map((c) => c.name).sort();
    expect(colNames).toEqual(
      ['day', 'id', 'minutes', 'submitted_at', 'tz', 'user_id'].sort(),
    );
  });
});

// ─── xp_ledger UNIQUE constraint ─────────────────────────────────────────────

describe('xp_ledger UNIQUE(user_id, day, kind) (Requirement 8.9)', () => {
  beforeEach(() => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('u1', 'alice', 'Alice', 'hash1')`,
    ).run();
  });

  it('allows inserting a qualifying_day entry', () => {
    expect(() => {
      db.prepare(
        `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
         VALUES ('x1', 'u1', '2024-01-01', 'qualifying_day', 10)`,
      ).run();
    }).not.toThrow();
  });

  it('rejects a duplicate (user_id, day, kind) entry', () => {
    db.prepare(
      `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
       VALUES ('x1', 'u1', '2024-01-01', 'qualifying_day', 10)`,
    ).run();

    expect(() => {
      db.prepare(
        `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
         VALUES ('x2', 'u1', '2024-01-01', 'qualifying_day', 10)`,
      ).run();
    }).toThrow();
  });

  it('allows different kinds on the same (user_id, day)', () => {
    db.prepare(
      `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
       VALUES ('x1', 'u1', '2024-01-07', 'qualifying_day', 10)`,
    ).run();

    expect(() => {
      db.prepare(
        `INSERT INTO xp_ledger (id, user_id, day, kind, xp)
         VALUES ('x2', 'u1', '2024-01-07', 'streak_bonus', 50)`,
      ).run();
    }).not.toThrow();
  });
});

// ─── friendships CHECK constraint ─────────────────────────────────────────────

describe('friendships CHECK(user_id_a < user_id_b) (design §3.2)', () => {
  beforeEach(() => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('aaa', 'alice', 'Alice', 'hash1'),
              ('bbb', 'bob',   'Bob',   'hash2')`,
    ).run();
  });

  it('allows an ordered pair (a < b)', () => {
    expect(() => {
      db.prepare(
        `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
         VALUES ('aaa', 'bbb', 'pending', 'aaa')`,
      ).run();
    }).not.toThrow();
  });

  it('rejects a reversed pair (a > b)', () => {
    expect(() => {
      db.prepare(
        `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
         VALUES ('bbb', 'aaa', 'pending', 'bbb')`,
      ).run();
    }).toThrow();
  });

  it('rejects an equal pair (a == b)', () => {
    expect(() => {
      db.prepare(
        `INSERT INTO friendships (user_id_a, user_id_b, status, requester_id)
         VALUES ('aaa', 'aaa', 'pending', 'aaa')`,
      ).run();
    }).toThrow();
  });
});

// ─── Cascade: user deletion ───────────────────────────────────────────────────

describe('CASCADE: deleting a user removes owned groups (Requirement 1.10)', () => {
  it('removes the group when owner is deleted', () => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('u1', 'alice', 'Alice', 'hash1')`,
    ).run();
    db.prepare(
      `INSERT INTO groups (id, name, join_code, owner_id)
       VALUES ('g1', 'Study Squad', 'ABCDEFGH', 'u1')`,
    ).run();

    // Verify setup.
    const before = db.prepare('SELECT id FROM groups WHERE id = ?').get('g1') as
      { id: string } | undefined;
    expect(before?.id).toBe('g1');

    db.prepare('DELETE FROM users WHERE id = ?').run('u1');

    const after = db.prepare('SELECT id FROM groups WHERE id = ?').get('g1') as
      { id: string } | undefined;
    expect(after).toBeUndefined();
  });
});

describe('CASCADE: deleting a user removes their auth_sessions (Requirement 1.10)', () => {
  it('removes auth_sessions when user is deleted', () => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('u1', 'alice', 'Alice', 'hash1')`,
    ).run();
    db.prepare(
      `INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
       VALUES ('s1', 'u1', 'hash_abc', '2099-01-01T00:00:00Z')`,
    ).run();

    const before = db.prepare('SELECT id FROM auth_sessions WHERE id = ?').get('s1') as
      { id: string } | undefined;
    expect(before?.id).toBe('s1');

    db.prepare('DELETE FROM users WHERE id = ?').run('u1');

    const after = db.prepare('SELECT id FROM auth_sessions WHERE id = ?').get('s1') as
      { id: string } | undefined;
    expect(after).toBeUndefined();
  });
});

describe('CASCADE: deleting a group removes group_memberships (Requirement 10.5)', () => {
  it('removes group_memberships when the group is deleted', () => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('u1', 'alice', 'Alice', 'hash1'),
              ('u2', 'bob',   'Bob',   'hash2')`,
    ).run();
    db.prepare(
      `INSERT INTO groups (id, name, join_code, owner_id)
       VALUES ('g1', 'Study Squad', 'ABCDEFGH', 'u1')`,
    ).run();
    db.prepare(
      `INSERT INTO group_memberships (group_id, user_id)
       VALUES ('g1', 'u2')`,
    ).run();

    const before = db
      .prepare('SELECT group_id FROM group_memberships WHERE group_id = ?')
      .get('g1') as { group_id: string } | undefined;
    expect(before?.group_id).toBe('g1');

    db.prepare('DELETE FROM groups WHERE id = ?').run('g1');

    const after = db
      .prepare('SELECT group_id FROM group_memberships WHERE group_id = ?')
      .get('g1') as { group_id: string } | undefined;
    expect(after).toBeUndefined();
  });
});

// ─── Sync bookkeeping on users (0004) ────────────────────────────────────────

describe('0004 sync projection columns on users', () => {
  const SYNC_COLUMNS =
    'sync_version, sync_day, sync_count, streak_length, streak_expires_at';

  beforeEach(() => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ('u1', 'alice', 'Alice', 'hash1')`,
    ).run();
  });

  it('starts every user with empty bookkeeping', () => {
    expect(db.prepare(`SELECT ${SYNC_COLUMNS} FROM users`).get()).toEqual({
      sync_version: 0,
      sync_day: '',
      sync_count: 0,
      streak_length: 0,
      streak_expires_at: 0,
    });
  });

  it('fills in the defaults for users that existed before the migration', () => {
    const old = new Database(':memory:');
    const files = readdirSync(MIGRATIONS_DIR).sort();
    for (const file of files) {
      if (file.startsWith('0004')) {
        old.exec(
          `INSERT INTO users (id, username, display_name, password_hash)
           VALUES ('u0', 'early', 'Early', 'hash')`,
        );
      }
      old.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf-8'));
    }
    expect(old.prepare('SELECT username, sync_version FROM users').all()).toEqual([
      { username: 'early', sync_version: 0 },
    ]);
    old.close();
  });

  it('adds up the XP that existed before 0005', () => {
    const old = new Database(':memory:');
    for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
      if (file.startsWith('0005')) {
        old.exec(
          `INSERT INTO users (id, username, display_name, password_hash)
           VALUES ('u0', 'early', 'Early', 'hash'), ('u1', 'idle', 'Idle', 'hash');
           INSERT INTO xp_ledger (id, user_id, day, kind, xp)
           VALUES ('x1', 'u0', '2026-03-10', 'qualifying_day', 10),
                  ('x2', 'u0', '2026-03-10', 'streak_bonus', 50)`,
        );
      }
      old.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf-8'));
    }
    expect(old.prepare('SELECT id, xp_total FROM users ORDER BY id').all()).toEqual([
      { id: 'u0', xp_total: 60 },
      { id: 'u1', xp_total: 0 },
    ]);
    old.close();
  });

  it('rejects a negative sync_version, naming the column', () => {
    expect(() => db.prepare('UPDATE users SET sync_version = -1').run()).toThrow(
      /CHECK constraint failed: sync_version/,
    );
  });

  it('rolls back the whole transaction when the expected version is stale', () => {
    const submit = db.transaction((expectedVersion: number, minutes: number) => {
      db.prepare(
        `INSERT INTO daily_summaries (id, user_id, day, tz, minutes)
         VALUES ('d1', 'u1', '2026-03-10', 'UTC', ?)
         ON CONFLICT (user_id, day) DO UPDATE SET minutes = excluded.minutes`,
      ).run(minutes);
      db.prepare(
        `UPDATE users SET sync_version =
           CASE WHEN sync_version = ? THEN sync_version + 1 ELSE -1 END
         WHERE id = 'u1'`,
      ).run(expectedVersion);
    });

    submit(0, 100);
    expect(() => submit(0, 999)).toThrow(/CHECK constraint failed/);
    expect(db.prepare('SELECT minutes FROM daily_summaries').all()).toEqual([
      { minutes: 100 },
    ]);
    expect(db.prepare('SELECT sync_version FROM users').get()).toEqual({
      sync_version: 1,
    });
  });
});

describe('0006 index on the expiry of sign-in sessions', () => {
  it('lets a sign-in delete expired sessions without reading all of them', () => {
    const plan = db
      .prepare('EXPLAIN QUERY PLAN DELETE FROM auth_sessions WHERE expires_at <= ?')
      .all('2026-01-01T00:00:00.000Z') as { detail: string }[];
    expect(plan.map(({ detail }) => detail).join()).toContain(
      'idx_auth_sessions_expires_at',
    );
  });
});
