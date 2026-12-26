-- 0005_xp_total.sql
-- The sum of a user's xp_ledger rows, written in the same batch as the ledger.
--
-- Leaderboards read this column instead of adding up the ledger of every user, which
-- would use up D1's daily allowance of rows read. Server-computed like the ledger.
ALTER TABLE users ADD COLUMN xp_total INTEGER NOT NULL DEFAULT 0;

UPDATE users
SET xp_total = COALESCE((SELECT SUM(xp) FROM xp_ledger WHERE user_id = users.id), 0);
