import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './migrations/index.js';

export type Database = DatabaseSync;
export type SqlValue = string | number | null;

/**
 * Opens (and initializes) the SQLite database.
 * Uses Node's built-in `node:sqlite` — no native compilation, no external service.
 *
 * Schema changes go through numbered migrations. Existing Step 1 databases are
 * baselined automatically, so upgrading never drops data.
 */
export function createDatabase(databasePath: string): Database {
  const path = databasePath === ':memory:' ? ':memory:' : resolve(databasePath);

  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }

  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  runMigrations(db, { databasePath: path });

  return db;
}

export function getRow<T>(
  db: Database,
  sql: string,
  ...params: SqlValue[]
): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function getAll<T>(
  db: Database,
  sql: string,
  ...params: SqlValue[]
): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function execute(
  db: Database,
  sql: string,
  ...params: SqlValue[]
): { changes: number } {
  const result = db.prepare(sql).run(...params);
  return { changes: Number(result.changes) };
}

export function withTransaction<T>(db: Database, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}

export function cleanupExpiredRecords(db: Database): void {
  const now = new Date().toISOString();
  execute(db, 'DELETE FROM sessions WHERE expires_at <= ?', now);
  execute(db, 'DELETE FROM login_codes WHERE expires_at <= ?', now);
  execute(
    db,
    `UPDATE change_proposals
        SET status = 'expired', decided_at = ?
      WHERE status = 'pending' AND expires_at <= ?`,
    now,
    now
  );
  execute(db, 'DELETE FROM rate_limits WHERE reset_at <= ?', Date.now());
}
