-- 0006_session_expiry_index.sql
-- Every sign-in deletes the sessions that have expired. Without this index each of them
-- reads the whole table, which counts towards D1's daily allowance of rows read.
CREATE INDEX idx_auth_sessions_expires_at ON auth_sessions(expires_at);
