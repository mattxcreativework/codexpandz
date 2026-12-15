import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/database.js';
import { runMigrations } from '../src/db/migrations/index.js';
import { schemaSql } from '../src/db/schema.js';
import type { Migration } from '../src/db/migrations/types.js';

function migration(id: number, sql: string, extra: Partial<Migration> = {}): Migration {
  return { id, name: `test_${id}`, sql, ...extra };
}

describe('migrações', () => {
  it('aplica as migrações em um banco novo e registra o histórico', () => {
    const db = createDatabase(':memory:');

    const rows = db
      .prepare('SELECT id, name FROM schema_migrations ORDER BY id')
      .all() as unknown as Array<{ id: number; name: string }>;

    expect(rows.map((row) => row.id)).toEqual([1, 2]);
    expect(rows[1]?.name).toBe('ai_core');

    const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(version.user_version).toBe(2);

    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as unknown as Array<{ name: string }>;

    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        'users',
        'conversations',
        'messages',
        'project_files',
        'change_proposals',
        'ai_audit',
        'ai_operations',
        'file_revisions',
        'rate_limits'
      ])
    );
  });

  it('é idempotente e não reexecuta migrações já aplicadas', () => {
    const db = createDatabase(':memory:');

    const result = runMigrations(db);
    expect(result.applied).toEqual([]);
    expect(result.skipped).toEqual([1, 2]);
  });

  it('faz baseline de um banco do Passo 1 sem apagar dados', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(schemaSql);
    db.exec(
      "INSERT INTO users (id, email, role) VALUES ('u1', 'legado@example.com', 'USER')"
    );

    const result = runMigrations(db);

    expect(result.applied).toEqual([2]);
    expect(result.skipped).toEqual([1]);

    const user = db.prepare("SELECT email FROM users WHERE id = 'u1'").get() as {
      email: string;
    };
    expect(user.email).toBe('legado@example.com');

    const aiTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'conversations'")
      .get();
    expect(aiTable).toBeDefined();
  });

  it('recusa uma migração já aplicada que foi alterada', () => {
    const db = createDatabase(':memory:');
    const original = migration(100, 'CREATE TABLE checksum_test (id TEXT);');

    runMigrations(db, { migrations: [original] });

    expect(() =>
      runMigrations(db, {
        migrations: [migration(100, 'CREATE TABLE checksum_test (id TEXT, extra TEXT);')]
      })
    ).toThrow(/alterada após ser aplicada/);
  });

  it('faz rollback completo quando uma migração falha', () => {
    const db = createDatabase(':memory:');
    const broken = migration(
      101,
      'CREATE TABLE rollback_test (id TEXT); INSERT INTO tabela_inexistente VALUES (1);'
    );

    expect(() => runMigrations(db, { migrations: [broken] })).toThrow(/Falha ao aplicar/);

    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'rollback_test'")
      .get();
    expect(table).toBeUndefined();

    const record = db
      .prepare('SELECT id FROM schema_migrations WHERE id = 101')
      .get();
    expect(record).toBeUndefined();
  });

  it('cria backup antes de uma migração destrutiva', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cx-migrations-'));
    const file = join(dir, 'test.db');
    const db = createDatabase(file);

    const destructive = migration(
      102,
      'ALTER TABLE projects ADD COLUMN test_column TEXT;',
      { destructive: true }
    );

    const result = runMigrations(db, {
      databasePath: file,
      migrations: [destructive]
    });

    expect(result.backupPath).toBeTruthy();
    expect(readdirSync(join(dir, 'backups')).some((name) => name.endsWith('.db'))).toBe(true);
  });
});
