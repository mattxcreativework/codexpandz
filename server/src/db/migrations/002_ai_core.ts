import type { Migration } from './types.js';

/**
 * 002 — Xpandz AI core (Step 2).
 *
 * Purely additive: no Step 1 table or column is touched, so existing data is
 * preserved. Append-only audit tables are enforced with triggers, not just
 * convention.
 */
export const migration002: Migration = {
  id: 2,
  name: 'ai_core',
  sql: /* sql */ `
CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id  TEXT REFERENCES projects(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_project ON conversations(project_id);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content         TEXT NOT NULL,
  provider        TEXT,
  model           TEXT,
  input_tokens    INTEGER,
  output_tokens   INTEGER,
  context_json    TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS project_files (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  content     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (project_id, path)
);

CREATE INDEX IF NOT EXISTS idx_project_files_project ON project_files(project_id, path);
CREATE INDEX IF NOT EXISTS idx_project_files_user ON project_files(user_id);

CREATE TABLE IF NOT EXISTS file_revisions (
  id          TEXT PRIMARY KEY,
  file_id     TEXT REFERENCES project_files(id) ON DELETE SET NULL,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  content     TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('manual', 'proposal', 'rollback')),
  proposal_id TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_file_revisions_project ON file_revisions(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_file_revisions_file ON file_revisions(file_id, created_at DESC);

CREATE TABLE IF NOT EXISTS change_proposals (
  id                     TEXT PRIMARY KEY,
  user_id                TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id             TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id        TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  summary                TEXT NOT NULL,
  operations_json        TEXT NOT NULL,
  operations_hash        TEXT NOT NULL,
  base_hashes_json       TEXT NOT NULL DEFAULT '{}',
  status                 TEXT NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'applied', 'rejected', 'expired', 'failed')),
  requires_strong_approval INTEGER NOT NULL DEFAULT 0,
  expires_at             TEXT NOT NULL,
  decided_at             TEXT,
  applied_at             TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_proposals_user ON change_proposals(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_project ON change_proposals(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_proposals_status ON change_proposals(status, expires_at);

CREATE TABLE IF NOT EXISTS ai_usage (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id    TEXT REFERENCES conversations(id) ON DELETE SET NULL,
  provider           TEXT NOT NULL,
  model              TEXT,
  input_tokens       INTEGER,
  output_tokens      INTEGER,
  total_tokens       INTEGER,
  tokens_estimated   INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd REAL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_user on ai_usage(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_conversation on ai_usage(conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ai_operations (
  id              TEXT PRIMARY KEY,
  user_id         TEXT,
  conversation_id TEXT,
  kind            TEXT NOT NULL CHECK (kind IN ('chat', 'proposal_apply')),
  provider        TEXT,
  model           TEXT,
  status          TEXT NOT NULL DEFAULT 'running'
                  CHECK (status IN ('running', 'completed', 'failed', 'aborted')),
  error           TEXT,
  started_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at     TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_operations_status ON ai_operations(status, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_operations_user ON ai_operations(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS ai_audit (
  id              TEXT PRIMARY KEY,
  event           TEXT NOT NULL,
  user_id         TEXT,
  email           TEXT,
  conversation_id TEXT,
  proposal_id     TEXT,
  tool            TEXT,
  files           TEXT,
  approval        TEXT,
  result          TEXT,
  error           TEXT,
  metadata        TEXT,
  ip              TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_audit_created ON ai_audit(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_audit_user ON ai_audit(user_id, created_at DESC);

-- Audit rows are append-only: even a compromised application account cannot
-- rewrite history through SQL.
CREATE TRIGGER IF NOT EXISTS trg_ai_audit_no_update
BEFORE UPDATE ON ai_audit
BEGIN
  SELECT RAISE(ABORT, 'ai_audit is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_ai_audit_no_delete
BEFORE DELETE ON ai_audit
BEGIN
  SELECT RAISE(ABORT, 'ai_audit is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;

CREATE TABLE IF NOT EXISTS ai_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key      TEXT PRIMARY KEY,
  hits     INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);

PRAGMA user_version = 2;
`
};
