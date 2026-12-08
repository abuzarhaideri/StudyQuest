-- 0001_initial.sql
-- Core user accounts and authentication session tables (design §3.2, §1).
--
-- Privacy boundary (Requirement 14.2):
--   - No study sessions, subjects, topics, notes, checkpoints or analytics here.
--   - auth_sessions stores LOGIN sessions (hashed token + expiry), NOT study sessions.
--
-- Security (Requirements 1.3, 1.4):
--   - password_hash stores PBKDF2-SHA256 or Argon2id output — never plaintext.
--   - token_hash stores SHA-256 of the CSPRNG session token — raw token never stored.
--
-- Deletion integrity (Requirement 1.10):
--   - Deleting a user cascades to auth_sessions.

-- Users table
CREATE TABLE users (
  id           TEXT NOT NULL PRIMARY KEY,
  username     TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_users_username ON users(username);

-- Authentication sessions (login sessions — distinct from study sessions)
CREATE TABLE auth_sessions (
  id          TEXT NOT NULL PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_auth_sessions_token_hash ON auth_sessions(token_hash);
CREATE INDEX idx_auth_sessions_user_id    ON auth_sessions(user_id);
