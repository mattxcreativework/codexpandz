import type { Database } from '../../db/database.js';
import { execute, getAll, getRow } from '../../db/database.js';
import { randomId } from '../../lib/crypto.js';

export interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/** Every query is scoped by user_id — ownership is enforced at the data layer. */
export function listProjects(db: Database, userId: string): Project[] {
  const rows = getAll<ProjectRow>(
    db,
    'SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC',
    userId
  );
  return rows.map(toProject);
}

export function findProject(db: Database, userId: string, projectId: string): ProjectRow | undefined {
  return getRow<ProjectRow>(
    db,
    'SELECT * FROM projects WHERE id = ? AND user_id = ?',
    projectId,
    userId
  );
}

export function getProject(db: Database, userId: string, projectId: string): Project | undefined {
  const row = findProject(db, userId, projectId);
  return row ? toProject(row) : undefined;
}

export function createProject(
  db: Database,
  userId: string,
  input: { name: string; description: string }
): Project {
  const id = randomId();
  execute(
    db,
    'INSERT INTO projects (id, user_id, name, description) VALUES (?, ?, ?, ?)',
    id,
    userId,
    input.name,
    input.description
  );

  const row = findProject(db, userId, id);
  if (!row) {
    throw new Error('Falha ao criar projeto.');
  }
  return toProject(row);
}

export function updateProject(
  db: Database,
  userId: string,
  projectId: string,
  input: { name?: string; description?: string }
): Project | undefined {
  const existing = findProject(db, userId, projectId);
  if (!existing) {
    return undefined;
  }

  const name = input.name ?? existing.name;
  const description = input.description ?? existing.description;
  const updatedAt = new Date().toISOString();

  execute(
    db,
    'UPDATE projects SET name = ?, description = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    name,
    description,
    updatedAt,
    projectId,
    userId
  );

  return {
    id: existing.id,
    name,
    description,
    createdAt: existing.created_at,
    updatedAt
  };
}

export function deleteProject(db: Database, userId: string, projectId: string): boolean {
  const result = execute(
    db,
    'DELETE FROM projects WHERE id = ? AND user_id = ?',
    projectId,
    userId
  );
  return result.changes > 0;
}
