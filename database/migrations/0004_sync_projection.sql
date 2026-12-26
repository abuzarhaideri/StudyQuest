-- 0004_sync_projection.sql
-- Per-user bookkeeping for daily-summary submission (Requirements 8.8-8.11).
--
-- These are columns on `users`; the permitted table list (14.2) is unchanged and
-- `daily_summaries` still carries no XP or streak column. Everything here is
-- server-computed. None of it can be submitted by a client.
--
--   sync_version       optimistic-concurrency counter. A submission increments it in
--                      the same batch that rewrites the ledger. If it moved since the
--                      history was read, the batch sets it to -1, violates the CHECK
--                      and rolls back whole, so a stale recompute can never win.
--   sync_day/_count    submissions accepted on the current UTC day (limit 20, 8.10).
--   streak_length      length of the user's most recent qualifying run.
--   streak_expires_at  UTC epoch ms at which that run lapses. The current streak is
--                      streak_length while now < streak_expires_at, otherwise 0.
ALTER TABLE users ADD COLUMN sync_version INTEGER NOT NULL DEFAULT 0 CHECK (sync_version >= 0);
ALTER TABLE users ADD COLUMN sync_day TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN sync_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN streak_length INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN streak_expires_at INTEGER NOT NULL DEFAULT 0;
