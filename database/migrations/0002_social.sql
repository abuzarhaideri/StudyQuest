-- 0002_social.sql
-- Study groups, memberships, and friendships (design §3.2, Requirements 10.1–10.5, 9.6).
--
-- Deletion integrity (Requirements 1.10, 10.5):
--   - Deleting a user cascades to: friendships (either side via user_id_a/user_id_b),
--     group_memberships (member rows only), and groups owned by that user (with their
--     membership rows, via the owner_id cascade).
--   - Deleting a group cascades to its group_memberships rows.
--
-- Friendship ordering invariant (design §3.2):
--   - Pairs are stored as (user_id_a < user_id_b) so each friendship has exactly
--     one canonical row. The CHECK constraint enforces this at the DB level.

-- Study groups
CREATE TABLE groups (
  id         TEXT NOT NULL PRIMARY KEY,
  name       TEXT NOT NULL,
  join_code  TEXT NOT NULL UNIQUE,
  owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_groups_join_code  ON groups(join_code);
CREATE INDEX idx_groups_owner_id   ON groups(owner_id);

-- Group memberships (composite PK: each user belongs at most once per group)
CREATE TABLE group_memberships (
  group_id  TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX idx_group_memberships_user_id ON group_memberships(user_id);

-- Friendships (ordered pair: user_id_a < user_id_b, enforced by CHECK)
CREATE TABLE friendships (
  user_id_a    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id_b    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  requester_id TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id_a, user_id_b),
  CHECK (user_id_a < user_id_b)
);

CREATE INDEX idx_friendships_user_id_b ON friendships(user_id_b);
