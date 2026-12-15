import type { Database } from '../../db/database.js';
import { execute, getAll, getRow } from '../../db/database.js';
import { randomId } from '../../lib/crypto.js';
import type { PublicUser, UserRole, UserRow } from './types.js';
import { toPublicUser } from './types.js';

export function findUserByEmail(db: Database, email: string): UserRow | undefined {
  return getRow<UserRow>(db, 'SELECT * FROM users WHERE email = ?', email);
}

export function findUserById(db: Database, id: string): UserRow | undefined {
  return getRow<UserRow>(db, 'SELECT * FROM users WHERE id = ?', id);
}

export function createUser(db: Database, email: string, role: UserRole): UserRow {
  const id = randomId();
  execute(db, 'INSERT INTO users (id, email, name, role) VALUES (?, ?, NULL, ?)', id, email, role);
  const user = findUserById(db, id);
  if (!user) {
    throw new Error('Falha ao criar usuário.');
  }
  return user;
}

/**
 * Looks up (or creates) the account for a passwordless login.
 * The SUPER_ADMIN role is derived only from the server-side allow-list e-mail.
 */
export function ensureUserForEmail(
  db: Database,
  email: string,
  superAdminEmail: string
): { user: UserRow; created: boolean } {
  const existing = findUserByEmail(db, email);

  if (!existing) {
    const role: UserRole = email === superAdminEmail ? 'SUPER_ADMIN' : 'USER';
    return { user: createUser(db, email, role), created: true };
  }

  if (email === superAdminEmail && existing.role !== 'SUPER_ADMIN') {
    execute(
      db,
      'UPDATE users SET role = ?, updated_at = ? WHERE id = ?',
      'SUPER_ADMIN',
      new Date().toISOString(),
      existing.id
    );
    return { user: { ...existing, role: 'SUPER_ADMIN' }, created: false };
  }

  return { user: existing, created: false };
}

/**
 * Invariant: exactly one SUPER_ADMIN — the configured owner.
 * Any other elevated account is demoted at startup.
 */
export function enforceSingleSuperAdmin(db: Database, ownerEmail: string): number {
  const result = execute(
    db,
    `UPDATE users
        SET role = 'USER', updated_at = ?
      WHERE role = 'SUPER_ADMIN' AND email <> ?`,
    new Date().toISOString(),
    ownerEmail
  );
  return result.changes;
}

/** Restores the configured owner to SUPER_ADMIN if the account already exists. */
export function promoteSuperAdmin(db: Database, email: string): UserRow | undefined {
  const user = findUserByEmail(db, email);
  if (!user || user.role === 'SUPER_ADMIN') {
    return user;
  }

  execute(
    db,
    'UPDATE users SET role = ?, updated_at = ? WHERE id = ?',
    'SUPER_ADMIN',
    new Date().toISOString(),
    user.id
  );

  return { ...user, role: 'SUPER_ADMIN' };
}

export function updateUserName(db: Database, id: string, name: string | null): UserRow {
  execute(
    db,
    'UPDATE users SET name = ?, updated_at = ? WHERE id = ?',
    name,
    new Date().toISOString(),
    id
  );
  const user = findUserById(db, id);
  if (!user) {
    throw new Error('Usuário não encontrado.');
  }
  return user;
}

export function listUsers(db: Database): Array<PublicUser & { projectCount: number }> {
  const rows = getAll<
    UserRow & { project_count: number }
  >(
    db,
    `SELECT u.*,
            (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS project_count
       FROM users u
      ORDER BY u.created_at ASC`
  );

  return rows.map((row) => ({
    ...toPublicUser(row),
    projectCount: Number(row.project_count)
  }));
}
