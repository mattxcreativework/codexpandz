import type { Database } from '../database.js';

/**
 * A migration is a numbered, immutable step.
 *
 * `sql` is hashed and stored when applied: editing a released migration changes
 * its checksum and the runner refuses to start, which prevents silent drift
 * between environments.
 */
export interface Migration {
  id: number;
  name: string;
  sql: string;
  /** Destructive migrations are backed up (VACUUM INTO) before running. */
  destructive?: boolean;
  /**
   * When true, the migration is considered already applied if the database
   * predates the migration system (Step 1 databases).
   */
  baselineIfPresent?: string;
}

export interface MigrationRecord {
  id: number;
  name: string;
  checksum: string;
  applied_at: string;
  execution_ms: number;
}

export interface MigrationResult {
  applied: number[];
  skipped: number[];
  backupPath: string | null;
}

export const MIGRATIONS_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  checksum    TEXT NOT NULL,
  applied_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  execution_ms INTEGER NOT NULL DEFAULT 0
);
`;

export function listApplied(db: Database): MigrationRecord[] {
  db.exec(MIGRATIONS_TABLE);
  return db
    .prepare('SELECT * FROM schema_migrations ORDER BY id ASC')
    .all() as unknown as MigrationRecord[];
}

function tableExists(db: Database, name: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(name);
  return Boolean(row);
}
