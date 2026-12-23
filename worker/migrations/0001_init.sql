-- alexyao.me email list. Times are ISO 8601 UTC strings unless noted.

CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'unsubscribed', 'bounced')),
  source TEXT NOT NULL DEFAULT 'site',
  tags_json TEXT NOT NULL DEFAULT '[]',
  -- SHA-256 hex of the emailed confirm token. The raw token is never stored.
  confirm_token_hash TEXT,
  confirm_expires_at TEXT,
  unsub_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  unsubscribed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers (status);
CREATE INDEX IF NOT EXISTS idx_subscribers_confirm ON subscribers (confirm_token_hash);

CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL,
  tag_filter TEXT,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL
);

-- Fixed-window rate limiter. bucket is "<kind>:<sha256 hex>", window_start is epoch seconds.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
