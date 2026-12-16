import type { Database } from '../db/database.js';
import { execute, getAll, getRow } from '../db/database.js';
import { randomId } from '../lib/crypto.js';
import { logger } from '../lib/logger.js';
import { sanitizeAuditValue } from './security.js';

export interface AiAuditInput {
  event: string;
  userId?: string | null;
  email?: string | null;
  conversationId?: string | null;
  proposalId?: string | null;
  tool?: string | null;
  files?: string[] | null;
  approval?: unknown;
  result?: string | null;
  error?: string | null;
  metadata?: unknown;
  ip?: string | null;
}

export interface AiAuditRow {
  id: string;
  event: string;
  user_id: string | null;
  email: string | null;
  conversation_id: string | null;
  proposal_id: string | null;
  tool: string | null;
  files: string | null;
  approval: string | null;
  result: string | null;
  error: string | null;
  metadata: string | null;
  ip: string | null;
  created_at: string;
}

function truncate(value: string | null | undefined, max = 500): string | null {
  if (!value) return null;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/**
 * Append-only AI audit. Failures are logged but never break the operation.
 * Callers must pass metadata only — never raw prompts containing secrets.
 */
export function recordAiAudit(db: Database, input: AiAuditInput): void {
  try {
    execute(
      db,
      `INSERT INTO ai_audit
         (id, event, user_id, email, conversation_id, proposal_id, tool, files,
          approval, result, error, metadata, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      randomId(),
      input.event,
      input.userId ?? null,
      input.email ?? null,
      input.conversationId ?? null,
      input.proposalId ?? null,
      input.tool ?? null,
      input.files ? JSON.stringify(input.files.slice(0, 20)) : null,
      input.approval ? JSON.stringify(sanitizeAuditValue(input.approval)) : null,
      truncate(input.result),
      truncate(input.error),
      input.metadata ? JSON.stringify(sanitizeAuditValue(input.metadata)) : null,
      input.ip ?? null
    );
  } catch (error) {
    logger.error('Falha ao registrar auditoria de IA', {
      event: input.event,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

export function listAiAudit(
  db: Database,
  options: { limit: number; offset: number }
): AiAuditRow[] {
  return getAll<AiAuditRow>(
    db,
    'SELECT * FROM ai_audit ORDER BY created_at DESC LIMIT ? OFFSET ?',
    options.limit,
    options.offset
  );
}

export interface AiOperationRow {
  id: string;
  user_id: string | null;
  conversation_id: string | null;
  kind: 'chat' | 'proposal_apply';
  provider: string | null;
  model: string | null;
  status: 'running' | 'completed' | 'failed' | 'aborted';
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export function startOperation(
  db: Database,
  input: {
    userId: string;
    conversationId?: string | null;
    kind: 'chat' | 'proposal_apply';
    provider?: string | null;
    model?: string | null;
  }
): string {
  const id = randomId();
  execute(
    db,
    `INSERT INTO ai_operations (id, user_id, conversation_id, kind, provider, model)
     VALUES (?, ?, ?, ?, ?, ?)`,
    id,
    input.userId,
    input.conversationId ?? null,
    input.kind,
    input.provider ?? null,
    input.model ?? null
  );
  return id;
}

export function finishOperation(
  db: Database,
  id: string,
  status: 'completed' | 'failed' | 'aborted',
  error?: string | null
): void {
  execute(
    db,
    `UPDATE ai_operations
        SET status = ?, error = ?, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND status = 'running'`,
    status,
    truncate(error, 300),
    id
  );
}

export function abortRunningOperations(db: Database): number {
  const result = execute(
    db,
    `UPDATE ai_operations
        SET status = 'aborted',
            error = 'Interrompida pelo mecanismo de emergência.',
            finished_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE status = 'running'`
  );
  return result.changes;
}

export function listAiOperations(
  db: Database,
  options: { status?: string; limit: number }
): AiOperationRow[] {
  if (options.status) {
    return getAll<AiOperationRow>(
      db,
      'SELECT * FROM ai_operations WHERE status = ? ORDER BY started_at DESC LIMIT ?',
      options.status,
      options.limit
    );
  }
  return getAll<AiOperationRow>(
    db,
    'SELECT * FROM ai_operations ORDER BY started_at DESC LIMIT ?',
    options.limit
  );
}

export function countRunningOperations(db: Database): number {
  const row = getRow<{ total: number }>(
    db,
    "SELECT COUNT(*) AS total FROM ai_operations WHERE status = 'running'"
  );
  return row?.total ?? 0;
}
