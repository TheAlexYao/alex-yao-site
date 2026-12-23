-- alexyao.me email list. Times are ISO 8601 UTC strings unless noted.

CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'unsubscribed', 'bounced')),
  source TEXT NOT NULL DEFAULT 'site',
  -- Confirmed consent scopes only: "newsletter", "kits", "kit:<slug>".
  tags_json TEXT NOT NULL DEFAULT '[]',
  -- The scope the outstanding confirm token would grant. Merged into tags_json
  -- only on POST /confirm, so nobody can add a scope to someone else's address.
  pending_tag TEXT,
  -- SHA-256 hex of the emailed confirm token. The raw token is never stored.
  confirm_token_hash TEXT,
  confirm_expires_at TEXT,
  unsub_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  -- Set when the one-time newsletter welcome email was accepted by Resend.
  welcomed_at TEXT,
  unsubscribed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers (status);
CREATE INDEX IF NOT EXISTS idx_subscribers_confirm ON subscribers (confirm_token_hash);

CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL,
  -- Audience: a tag ("newsletter", "kits", "kit:<slug>") or NULL for every active subscriber.
  tag_filter TEXT,
  status TEXT NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent')),
  recipient_count INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  -- Set once no unsent active recipient is left.
  sent_at TEXT
);

-- One row per broadcast recipient once a batch was attempted. A 'sent' row is
-- never sent again, so an interrupted broadcast can be resumed safely.
CREATE TABLE IF NOT EXISTS broadcast_deliveries (
  broadcast_slug TEXT NOT NULL,
  subscriber_id INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (broadcast_slug, subscriber_id)
);

-- Fixed-window rate limiter. bucket is "<kind>:<sha256 hex>" or "global:confirm:YYYY-MM-DD",
-- window_start is epoch seconds.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
