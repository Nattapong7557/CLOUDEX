-- ═══════════════════════════════════════════════════════════════════════════
--  CLOUDEX database schema
--
--  Idempotent: every statement uses IF NOT EXISTS / OR REPLACE, so running it
--  again is safe. New tables or columns are appended here and applied with
--  `npm run db:setup` (project rule: no migrations / no backups needed).
--
--  Conventions
--   - Primary keys: UUID (not guessable, unlike 1,2,3… → harder to enumerate)
--   - Timestamps: TIMESTAMPTZ (always stored in UTC)
--   - Fixed value sets: TEXT + CHECK constraint (easy to extend later)
--   - Foreign keys: ON DELETE CASCADE where the child cannot exist alone
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS citext;   -- case-insensitive text (emails)
CREATE EXTENSION IF NOT EXISTS pg_trgm;  -- trigram index for fast "contains" search on file names

-- Keeps updated_at current on every UPDATE.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ───────────────────────────────────────────────────────────────────────────
--  users — CLOUDEX accounts (identity is independent from Google accounts)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          CITEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  display_name   TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 100),
  role           TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
--  refresh_tokens — only a SHA-256 hash is stored; the raw token lives in
--  the user's httpOnly cookie. family_id groups a chain of rotated tokens so
--  reuse of an old token can revoke the whole chain.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id       UUID NOT NULL,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  revoked_at      TIMESTAMPTZ,
  replaced_by_id  UUID REFERENCES refresh_tokens (id) ON DELETE SET NULL,
  user_agent      TEXT,
  ip              INET,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_id_idx ON refresh_tokens (family_id);

-- ───────────────────────────────────────────────────────────────────────────
--  oauth_states — one-time anti-CSRF values for the Google OAuth flow.
--  Stored server-side so the callback can identify the user without relying
--  on cookies (SameSite=Strict cookies are not sent on Google's redirect).
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS oauth_states (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  state_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS oauth_states_expires_at_idx ON oauth_states (expires_at);

-- Step 5: PKCE code verifier, kept server-side for the 10 minutes a connect flow may take.
ALTER TABLE oauth_states ADD COLUMN IF NOT EXISTS code_verifier TEXT;

-- ───────────────────────────────────────────────────────────────────────────
--  google_accounts — Google Drive accounts linked to a CLOUDEX user.
--  Tokens are AES-256-GCM encrypted by the application before insert.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS google_accounts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  google_sub          TEXT NOT NULL,             -- Google's stable account ID
  email               CITEXT NOT NULL,
  display_name        TEXT,
  avatar_url          TEXT,
  access_token_enc    TEXT,
  refresh_token_enc   TEXT NOT NULL,
  token_expires_at    TIMESTAMPTZ,
  scopes              TEXT[] NOT NULL DEFAULT '{}',
  status              TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active', 'reauth_required', 'error')),
  last_error          TEXT,
  quota_used_bytes    BIGINT,
  quota_limit_bytes   BIGINT,                     -- NULL = unlimited storage
  changes_page_token  TEXT,                       -- bookmark for incremental sync
  last_synced_at      TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, google_sub)
);

CREATE INDEX IF NOT EXISTS google_accounts_user_id_idx ON google_accounts (user_id);

-- Step 5: how to read the quota — a personal plan, an organization's shared pool, or unlimited.
ALTER TABLE google_accounts ADD COLUMN IF NOT EXISTS quota_scope TEXT
  CHECK (quota_scope IN ('personal', 'organization', 'unlimited'));

CREATE OR REPLACE TRIGGER google_accounts_set_updated_at
  BEFORE UPDATE ON google_accounts FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ───────────────────────────────────────────────────────────────────────────
--  files — cached Drive metadata (never file contents).
--  The frontend always addresses files by our own UUID, not Google's ID.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS files (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_account_id  UUID NOT NULL REFERENCES google_accounts (id) ON DELETE CASCADE,
  google_file_id     TEXT NOT NULL,
  name               TEXT NOT NULL,
  mime_type          TEXT NOT NULL,
  is_folder          BOOLEAN GENERATED ALWAYS AS (mime_type = 'application/vnd.google-apps.folder') STORED,
  size_bytes         BIGINT,                      -- NULL for folders and Google-native docs
  parent_google_id   TEXT,                        -- NULL = no parent we can see (e.g. shared item)
  trashed            BOOLEAN NOT NULL DEFAULT false,
  created_time       TIMESTAMPTZ,
  modified_time      TIMESTAMPTZ,
  web_view_link      TEXT,
  icon_link          TEXT,
  thumbnail_link     TEXT,
  synced_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (google_account_id, google_file_id)
);

CREATE INDEX IF NOT EXISTS files_account_parent_idx ON files (google_account_id, parent_google_id);
CREATE INDEX IF NOT EXISTS files_account_modified_idx ON files (google_account_id, modified_time DESC);
CREATE INDEX IF NOT EXISTS files_name_trgm_idx ON files USING gin (name gin_trgm_ops);

-- Step 6: real ID of each account's "My Drive" root folder (top-level files list it as parent).
ALTER TABLE google_accounts ADD COLUMN IF NOT EXISTS root_folder_id TEXT;

-- ───────────────────────────────────────────────────────────────────────────
--  sync_runs — history of every synchronisation (shown on Sync Status page)
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sync_runs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_account_id  UUID NOT NULL REFERENCES google_accounts (id) ON DELETE CASCADE,
  trigger            TEXT NOT NULL CHECK (trigger IN ('initial', 'manual', 'scheduled')),
  status             TEXT NOT NULL DEFAULT 'running'
                     CHECK (status IN ('running', 'succeeded', 'failed')),
  items_changed      INTEGER NOT NULL DEFAULT 0,
  error_message      TEXT,
  started_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS sync_runs_account_started_idx ON sync_runs (google_account_id, started_at DESC);

-- ───────────────────────────────────────────────────────────────────────────
--  notifications — in-app notifications per user
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN (
                'sync_failed', 'reauth_required', 'upload_succeeded',
                'upload_failed', 'storage_almost_full')),
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}',
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

-- ───────────────────────────────────────────────────────────────────────────
--  activity_logs — append-only audit trail (visible to admins).
--  metadata must never contain file names (admin privacy rule).
--  user_id is kept nullable so logs survive the user's deletion.
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS activity_logs (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      UUID REFERENCES users (id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  target_type  TEXT,
  target_id    TEXT,
  ip           INET,
  user_agent   TEXT,
  metadata     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS activity_logs_created_idx ON activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_user_created_idx ON activity_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_action_idx ON activity_logs (action);

-- ───────────────────────────────────────────────────────────────────────────
--  user_settings — one row per user; created on first read with defaults
-- ───────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_settings (
  user_id                     UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  auto_sync_interval_minutes  INTEGER NOT NULL DEFAULT 15
                              CHECK (auto_sync_interval_minutes = 0
                                     OR auto_sync_interval_minutes BETWEEN 5 AND 1440),
  notification_prefs          JSONB NOT NULL DEFAULT '{
                                "sync_failed": true,
                                "reauth_required": true,
                                "upload_succeeded": true,
                                "upload_failed": true,
                                "storage_almost_full": true
                              }',
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE TRIGGER user_settings_set_updated_at
  BEFORE UPDATE ON user_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
