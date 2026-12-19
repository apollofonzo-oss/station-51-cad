CREATE TABLE IF NOT EXISTS incidents (
 id TEXT PRIMARY KEY, call_type TEXT NOT NULL, location TEXT, address TEXT,
 units TEXT NOT NULL, priority TEXT, caller_info TEXT, created_at TEXT NOT NULL,
 expires_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE'
);
CREATE INDEX IF NOT EXISTS idx_incidents_expiry ON incidents(status, expires_at);
