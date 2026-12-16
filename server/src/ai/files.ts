import type { Database } from '../db/database.js';
import { execute, getAll, getRow, withTransaction } from '../db/database.js';
import { randomId, sha256 } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { getProject } from '../modules/projects/service.js';

export const MAX_FILE_CHARS = 200_000;
export const MAX_PROJECT_CHARS = 2_000_000;

const RESERVED_NAMES =
  /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export interface ProjectFileRow {
  id: string;
  project_id: string;
  user_id: string;
  path: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  path: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  contentHash: string;
}

export interface ProjectFileSummary {
  id: string;
  path: string;
  bytes: number;
  updatedAt: string;
}

export interface FileRevision {
  id: string;
  fileId: string | null;
  path: string;
  content: string;
  contentHash: string;
  reason: 'manual' | 'proposal' | 'rollback';
  proposalId: string | null;
  createdAt: string;
}

function toFile(row: ProjectFileRow): ProjectFile {
  return {
    id: row.id,
    projectId: row.project_id,
    path: row.path,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    contentHash: sha256(row.content)
  };
}

export function assertProjectAccess(db: Database, userId: string, projectId: string): void {
  if (!getProject(db, userId, projectId)) {
    throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
  }
}

/** Canonical, relative, traversal-free project path. */
export function normalizePath(input: string): string {
  const path = input.trim().replace(/\\/g, '/');

  if (!path || path.length > 200) {
    throw new AppError(400, 'INVALID_PATH', 'Informe um caminho válido (até 200 caracteres).');
  }
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path)) {
    throw new AppError(400, 'INVALID_PATH', 'O caminho deve ser relativo ao projeto.');
  }
  if (path.includes('\0')) {
    throw new AppError(400, 'INVALID_PATH', 'O caminho contém caracteres inválidos.');
  }

  const segments = path.split('/');
  if (
    segments.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.length > 80 ||
        RESERVED_NAMES.test(segment)
    )
  ) {
    throw new AppError(400, 'INVALID_PATH', 'O caminho contém segmentos inválidos.');
  }

  if (!/^[A-Za-z0-9._@()+\- /]+$/.test(path)) {
    throw new AppError(400, 'INVALID_PATH', 'O caminho contém caracteres não permitidos.');
  }

  return path;
}

export function isSensitivePath(path: string): boolean {
  const lower = path.toLowerCase();
  const segments = lower.split('/');
  if (segments.some((segment) => ['.git', 'node_modules', '.ssh'].includes(segment))) {
    return true;
  }

  const base = segments.at(-1) ?? '';
  if (/^\.env(\..*)?$/.test(base)) return true;
  if (/^(id_rsa|id_ed25519|secrets?|credentials?)(\..*)?$/.test(base)) return true;
  if (/\.(pem|key|p12|pfx|db|sqlite|sqlite3|log)$/.test(base)) return true;

  return false;
}

export function assertPathAllowed(input: string): string {
  const path = normalizePath(input);
  if (isSensitivePath(path)) {
    throw new AppError(
      403,
      'SENSITIVE_PATH',
      'Arquivos de segredos, credenciais e artefatos internos não são acessíveis.'
    );
  }
  return path;
}

export function assertContentAllowed(content: string): void {
  if (Buffer.byteLength(content, 'utf8') > MAX_FILE_CHARS) {
    throw new AppError(
      413,
      'FILE_TOO_LARGE',
      `O arquivo excede o limite de ${MAX_FILE_CHARS} bytes.`
    );
  }
}

function assertProjectBudget(
  db: Database,
  projectId: string,
  nextContentLength: number,
  replacedLength = 0
): void {
  const row = getRow<{ total: number | null }>(
    db,
    'SELECT SUM(LENGTH(content)) AS total FROM project_files WHERE project_id = ?',
    projectId
  );
  const total = Number(row?.total ?? 0) - replacedLength + nextContentLength;
  if (total > MAX_PROJECT_CHARS) {
    throw new AppError(
      413,
      'PROJECT_TOO_LARGE',
      'O workspace do projeto excedeu o limite total de conteúdo.'
    );
  }
}

export function listFiles(
  db: Database,
  userId: string,
  projectId: string
): ProjectFileSummary[] {
  assertProjectAccess(db, userId, projectId);
  const rows = getAll<ProjectFileRow>(
    db,
    `SELECT id, project_id, user_id, path, content, created_at, updated_at
       FROM project_files
      WHERE project_id = ? AND user_id = ?
      ORDER BY path ASC`,
    projectId,
    userId
  );

  return rows.map((row) => ({
    id: row.id,
    path: row.path,
    bytes: Buffer.byteLength(row.content, 'utf8'),
    updatedAt: row.updated_at
  }));
}

export function getFile(
  db: Database,
  userId: string,
  projectId: string,
  fileId: string
): ProjectFile | undefined {
  const row = getRow<ProjectFileRow>(
    db,
    'SELECT * FROM project_files WHERE id = ? AND project_id = ? AND user_id = ?',
    fileId,
    projectId,
    userId
  );
  return row ? toFile(row) : undefined;
}

export function findFileByPath(
  db: Database,
  userId: string,
  projectId: string,
  path: string
): ProjectFileRow | undefined {
  return getRow<ProjectFileRow>(
    db,
    'SELECT * FROM project_files WHERE project_id = ? AND user_id = ? AND path = ?',
    projectId,
    userId,
    path
  );
}

function insertRevision(
  db: Database,
  input: {
    fileId: string | null;
    projectId: string;
    userId: string;
    path: string;
    content: string;
    reason: FileRevision['reason'];
    proposalId?: string | null;
  }
): void {
  execute(
    db,
    `INSERT INTO file_revisions
       (id, file_id, project_id, user_id, path, content, content_hash, reason, proposal_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    randomId(),
    input.fileId,
    input.projectId,
    input.userId,
    input.path,
    input.content,
    sha256(input.content),
    input.reason,
    input.proposalId ?? null
  );
}

function touchProject(db: Database, projectId: string): void {
  execute(
    db,
    'UPDATE projects SET updated_at = ? WHERE id = ?',
    new Date().toISOString(),
    projectId
  );
}

/** Low-level writes assume the caller owns the transaction (proposal apply). */
export function applyCreateFile(
  db: Database,
  input: {
    userId: string;
    projectId: string;
    path: string;
    content: string;
    reason?: FileRevision['reason'];
    proposalId?: string | null;
  }
): ProjectFile {
  const path = assertPathAllowed(input.path);
  assertContentAllowed(input.content);

  if (findFileByPath(db, input.userId, input.projectId, path)) {
    throw new AppError(409, 'FILE_EXISTS', `O arquivo ${path} já existe.`);
  }

  assertProjectBudget(db, input.projectId, Buffer.byteLength(input.content, 'utf8'));

  const id = randomId();
  execute(
    db,
    'INSERT INTO project_files (id, project_id, user_id, path, content) VALUES (?, ?, ?, ?, ?)',
    id,
    input.projectId,
    input.userId,
    path,
    input.content
  );

  insertRevision(db, {
    fileId: id,
    projectId: input.projectId,
    userId: input.userId,
    path,
    content: input.content,
    reason: input.reason ?? 'manual',
    proposalId: input.proposalId
  });

  touchProject(db, input.projectId);

  const row = getRow<ProjectFileRow>(db, 'SELECT * FROM project_files WHERE id = ?', id);
  if (!row) throw new Error('Falha ao criar arquivo.');
  return toFile(row);
}

export function applyUpdateFile(
  db: Database,
  input: {
    userId: string;
    projectId: string;
    fileId: string;
    content: string;
    reason?: FileRevision['reason'];
    proposalId?: string | null;
  }
): ProjectFile {
  const existing = getFile(db, input.userId, input.projectId, input.fileId);
  if (!existing) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'Arquivo não encontrado.');
  }

  assertContentAllowed(input.content);
  assertProjectBudget(
    db,
    input.projectId,
    Buffer.byteLength(input.content, 'utf8'),
    Buffer.byteLength(existing.content, 'utf8')
  );

  execute(
    db,
    `UPDATE project_files
        SET content = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND project_id = ? AND user_id = ?`,
    input.content,
    input.fileId,
    input.projectId,
    input.userId
  );

  insertRevision(db, {
    fileId: input.fileId,
    projectId: input.projectId,
    userId: input.userId,
    path: existing.path,
    content: input.content,
    reason: input.reason ?? 'manual',
    proposalId: input.proposalId
  });

  touchProject(db, input.projectId);

  const updated = getFile(db, input.userId, input.projectId, input.fileId);
  if (!updated) throw new Error('Falha ao atualizar arquivo.');
  return updated;
}

export function applyDeleteFile(
  db: Database,
  input: {
    userId: string;
    projectId: string;
    fileId: string;
    reason?: FileRevision['reason'];
    proposalId?: string | null;
  }
): { path: string } {
  const existing = getFile(db, input.userId, input.projectId, input.fileId);
  if (!existing) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'Arquivo não encontrado.');
  }

  insertRevision(db, {
    fileId: existing.id,
    projectId: input.projectId,
    userId: input.userId,
    path: existing.path,
    content: existing.content,
    reason: input.reason ?? 'manual',
    proposalId: input.proposalId
  });

  execute(
    db,
    'DELETE FROM project_files WHERE id = ? AND project_id = ? AND user_id = ?',
    input.fileId,
    input.projectId,
    input.userId
  );

  touchProject(db, input.projectId);
  return { path: existing.path };
}

export function createFile(
  db: Database,
  input: { userId: string; projectId: string; path: string; content: string }
): ProjectFile {
  assertProjectAccess(db, input.userId, input.projectId);
  return withTransaction(db, () => applyCreateFile(db, input));
}

export function updateFileContent(
  db: Database,
  input: { userId: string; projectId: string; fileId: string; content: string }
): ProjectFile {
  assertProjectAccess(db, input.userId, input.projectId);
  return withTransaction(db, () => applyUpdateFile(db, input));
}

export function deleteFile(
  db: Database,
  input: { userId: string; projectId: string; fileId: string }
): void {
  assertProjectAccess(db, input.userId, input.projectId);
  withTransaction(db, () => {
    applyDeleteFile(db, input);
  });
}

export function listFileRevisions(
  db: Database,
  input: { userId: string; projectId: string; fileId?: string; limit?: number }
): FileRevision[] {
  assertProjectAccess(db, input.userId, input.projectId);

  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const rows = input.fileId
    ? getAll<{
        id: string;
        file_id: string | null;
        path: string;
        content: string;
        content_hash: string;
        reason: FileRevision['reason'];
        proposal_id: string | null;
        created_at: string;
      }>(
        db,
        `SELECT * FROM file_revisions
          WHERE project_id = ? AND user_id = ? AND file_id = ?
          ORDER BY created_at DESC LIMIT ?`,
        input.projectId,
        input.userId,
        input.fileId,
        limit
      )
    : getAll<{
        id: string;
        file_id: string | null;
        path: string;
        content: string;
        content_hash: string;
        reason: FileRevision['reason'];
        proposal_id: string | null;
        created_at: string;
      }>(
        db,
        `SELECT * FROM file_revisions
          WHERE project_id = ? AND user_id = ?
          ORDER BY created_at DESC LIMIT ?`,
        input.projectId,
        input.userId,
        limit
      );

  return rows.map((row) => ({
    id: row.id,
    fileId: row.file_id,
    path: row.path,
    content: row.content,
    contentHash: row.content_hash,
    reason: row.reason,
    proposalId: row.proposal_id,
    createdAt: row.created_at
  }));
}
