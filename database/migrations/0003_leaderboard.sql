-- 0003_leaderboard.sql
-- Daily summaries and XP ledger (design §3.2, Requirements 8.6–8.11, 14.2, 14.7).
--
-- Privacy boundary (Requirements 14.2, 14.7):
--   - daily_summaries stores ONLY {user_id, day, tz, minutes}. No xp, no streak,
--     no session details, no subjects, no topics, no notes.
--   - xp_ledger is 100% SERVER-COMPUTED from daily_summaries. No client can
--     submit XP values directly.
--
-- Idempotency (Requirements 8.8, 8.9):
--   - daily_summaries has UNIQUE(user_id, day): last-write-wins via upsert.
--   - xp_ledger has UNIQUE(user_id, day, kind): prevents double-awarding when
--     the full ledger is recomputed (delete+reinsert within a transaction).
--
-- Deletion integrity (Requirement 1.10):
--   - Deleting a user cascades to daily_summaries and xp_ledger.

-- Self-reported daily summaries — only minimal fields (8.6)
CREATE TABLE daily_summaries (
  id           TEXT NOT NULL PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day          TEXT NOT NULL,              -- 'YYYY-MM-DD' in user's local timezone
  tz           TEXT NOT NULL,              -- IANA timezone string recorded with the day
  minutes      INTEGER NOT NULL CHECK (minutes >= 0 AND minutes <= 1440),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, day)                    -- last-write-wins via upsert (8.8)
);

CREATE INDEX idx_daily_summaries_user_id ON daily_summaries(user_id);
CREATE INDEX idx_daily_summaries_day     ON daily_summaries(day);

-- Server-computed XP ledger — never client-submitted
CREATE TABLE xp_ledger (
  id         TEXT NOT NULL PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('qualifying_day', 'streak_bonus')),
  xp         INTEGER NOT NULL CHECK (xp > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, day, kind)              -- prevents double-awarding on recompute (8.9)
);

CREATE INDEX idx_xp_ledger_user_id ON xp_ledger(user_id);
