import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Database } from '../database.js';
import { migration001 } from './001_initial.js';
import { migration002 } from './002_ai_core.js';
import {
  listApplied,
  MIGRATIONS_TABLE,
  type Migration,
  type MigrationResult
} from './types.js';

export const migrations: Migration[] = [migration001, migration002];

export function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

function tableExists(db: Database, name: string): boolean {
  return Boolean(
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  );
}

/** Consistent, atomic backup using SQLite itself (safe with WAL). */
function backupDatabase(db: Database, databasePath: string, migration: Migration): string {
  const dir = join(dirname(resolve(databasePath)), 'backups');
  mkdirSync(dir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `${stamp}-pre-${migration.id}-${migration.name}.db`);

  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  return file;
}

export interface MigrationOptions {
  databasePath?: string;
  /** Tests inject a custom, isolated migration list. */
  migrations?: Migration[];
}

/**
 * Applies pending migrations in order.
 *
 * Guarantees:
 * - each migration runs at most once (history table + primary key);
 * - a released migration cannot be edited silently (checksum mismatch aborts);
 * - a failure rolls the migration back, leaving the database unchanged;
 * - existing Step 1 databases are baselined instead of re-created;
 * - destructive migrations get a physical backup first.
 */
export function runMigrations(db: Database, options: MigrationOptions = {}): MigrationResult {
  db.exec(MIGRATIONS_TABLE);

  const applied = listApplied(db);
  const appliedById = new Map(applied.map((record) => [record.id, record]));
  const inMemory = !options.databasePath || options.databasePath === ':memory:';
  const list = options.migrations ?? migrations;

  const result: MigrationResult = { applied: [], skipped: [], backupPath: null };

  for (const migration of [...list].sort((a, b) => a.id - b.id)) {
    const expected = checksum(migration.sql);
    const previous = appliedById.get(migration.id);

    if (previous) {
      if (previous.checksum !== expected) {
        throw new Error(
          `Migration ${migration.id} (${migration.name}) foi alterada após ser aplicada. ` +
            'Crie uma nova migration em vez de editar uma existente.'
        );
      }
      result.skipped.push(migration.id);
      continue;
    }

    const isBaseline =
      applied.length === 0 &&
      Boolean(migration.baselineIfPresent) &&
      tableExists(db, migration.baselineIfPresent!);

    if (migration.destructive && !inMemory) {
      result.backupPath = backupDatabase(db, options.databasePath!, migration);
    }

    const startedAt = Date.now();
    db.exec('BEGIN IMMEDIATE;');

    try {
      if (!isBaseline) {
        db.exec(migration.sql);
      }

      const elapsed = Date.now() - startedAt;
      db.prepare(
        `INSERT INTO schema_migrations (id, name, checksum, execution_ms)
         VALUES (?, ?, ?, ?)`
      ).run(migration.id, migration.name, expected, elapsed);

      db.exec('COMMIT;');
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // SQLite may already have rolled the transaction back on its own.
      }
      throw new Error(
        `Falha ao aplicar migration ${migration.id} (${migration.name}): ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    // Keep SQLite's own version marker in sync, outside the transaction.
    db.exec(`PRAGMA user_version = ${migration.id};`);

    appliedById.set(migration.id, {
      id: migration.id,
      name: migration.name,
      checksum: expected,
      applied_at: new Date().toISOString(),
      execution_ms: 0
    });

    if (isBaseline) {
      result.skipped.push(migration.id);
    } else {
      result.applied.push(migration.id);
    }
  }

  return result;
}

export { listApplied };
