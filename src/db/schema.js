export const schema = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  disabled INTEGER NOT NULL DEFAULT 0 CHECK (disabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS user_quota_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  auto_disable INTEGER NOT NULL CHECK (auto_disable IN (0, 1)),
  threshold_percent INTEGER NOT NULL CHECK (threshold_percent BETWEEN 0 AND 100),
  auto_enable INTEGER NOT NULL CHECK (auto_enable IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('claude', 'codex')),
  verifier TEXT NOT NULL,
  account_id INTEGER REFERENCES provider_accounts(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- Canonical credential store. The portal — not a router — owns the refresh
-- token: it refreshes ahead of expiry and pushes only the access token out, so
-- two routers can serve the same upstream account without racing each other on
-- a single-use refresh token.
CREATE TABLE IF NOT EXISTS provider_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('claude', 'codex')),
  upstream_subject TEXT NOT NULL,
  display_name TEXT NOT NULL,
  credential_envelope TEXT NOT NULL,
  desired_enabled INTEGER NOT NULL DEFAULT 1 CHECK (desired_enabled IN (0, 1)),
  credential_status TEXT NOT NULL DEFAULT 'active' CHECK (credential_status IN ('active', 'needs_reauth', 'revoked')),
  -- Monotonic per account. Routers reject an older version, so a slow sync
  -- retry can never overwrite a newer access token with a stale one.
  token_version INTEGER NOT NULL DEFAULT 1,
  access_expires_at TEXT,
  last_refresh_at TEXT,
  last_refresh_error TEXT,
  quota_auto_disabled INTEGER NOT NULL DEFAULT 0 CHECK (quota_auto_disabled IN (0, 1)),
  quota_session_reset_at TEXT,
  quota_reset_window TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider, upstream_subject)
) STRICT;
CREATE INDEX IF NOT EXISTS provider_accounts_owner_id ON provider_accounts(owner_id);
CREATE INDEX IF NOT EXISTS provider_accounts_expiry ON provider_accounts(access_expires_at);

CREATE TABLE IF NOT EXISTS router_connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL REFERENCES provider_accounts(id) ON DELETE CASCADE,
  router TEXT NOT NULL CHECK (router IN ('ninerouter', 'omniroute')),
  remote_id TEXT,
  synced_token_version INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'active', 'disabled', 'failed', 'needs_reauth', 'unsupported')),
  last_error TEXT,
  last_synced_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(account_id, router)
) STRICT;

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE INDEX IF NOT EXISTS audit_created_at ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS audit_account_action ON audit_log(target_type, target_id, action, id);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

-- Model catalog shown to Portal users. It is reference data only: it never
-- changes LiteLLM routing or pricing.
CREATE TABLE IF NOT EXISTS model_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  model TEXT NOT NULL COLLATE NOCASE UNIQUE,
  tiers TEXT NOT NULL,
  input_price REAL NOT NULL CHECK (input_price >= 0),
  output_price REAL NOT NULL CHECK (output_price >= 0),
  position INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS model_families (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL UNIQUE CHECK (length(title) BETWEEN 1 AND 64 AND title NOT GLOB '*[^a-z0-9_-]*'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS model_family_links (
  model_id INTEGER NOT NULL REFERENCES model_catalog(id) ON DELETE CASCADE,
  family_id INTEGER NOT NULL REFERENCES model_families(id) ON DELETE CASCADE,
  PRIMARY KEY (model_id, family_id)
) STRICT;
CREATE INDEX IF NOT EXISTS model_family_links_family ON model_family_links(family_id);

CREATE TABLE IF NOT EXISTS model_tiers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL UNIQUE CHECK (length(title) BETWEEN 1 AND 64 AND title NOT GLOB '*[^a-z0-9_-]*'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS model_tier_links (
  model_id INTEGER NOT NULL REFERENCES model_catalog(id) ON DELETE CASCADE,
  tier_id INTEGER NOT NULL REFERENCES model_tiers(id) ON DELETE CASCADE,
  PRIMARY KEY (model_id, tier_id)
) STRICT;
CREATE INDEX IF NOT EXISTS model_tier_links_tier ON model_tier_links(tier_id);

-- Traffic page. Only aggregates are stored: no prompt, key, user or e-mail.
-- step is 60 (kept 48 hours) or 3600 (kept 31 days). leaf is the account,
-- connection or GPU host inside a node, empty when the source has none.
CREATE TABLE IF NOT EXISTS traffic_buckets (
  source TEXT NOT NULL,
  step INTEGER NOT NULL CHECK (step IN (60, 3600)),
  t INTEGER NOT NULL,
  node TEXT NOT NULL,
  leaf TEXT NOT NULL,
  model TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  cached INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  cache_write INTEGER, -- null: not reported
  reasoning INTEGER, -- the part that was reported, null: none
  PRIMARY KEY (source, step, t, node, leaf, model)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS traffic_sources (
  source TEXT PRIMARY KEY,
  last_ok INTEGER,
  error TEXT,
  data TEXT NOT NULL DEFAULT '{}'
) STRICT;

-- Connections as last reported by a router. Rows are never deleted, so past
-- traffic keeps its name after a connection is removed.
CREATE TABLE IF NOT EXISTS traffic_accounts (
  source TEXT NOT NULL,
  id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_name TEXT,
  label TEXT,
  auth_type TEXT,
  portal_id INTEGER,
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  listed INTEGER NOT NULL DEFAULT 1 CHECK (listed IN (0, 1)),
  PRIMARY KEY (source, id)
) STRICT, WITHOUT ROWID;
`;
