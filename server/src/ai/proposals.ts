import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { execute, getAll, getRow, withTransaction } from '../db/database.js';
import { randomId, safeEqual, sha256 } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { recordAiAudit } from './audit.js';
import {
  applyCreateFile,
  applyDeleteFile,
  applyUpdateFile,
  assertContentAllowed,
  assertPathAllowed,
  findFileByPath
} from './files.js';
import { OPERATION_PERMISSION, assertCan } from './policy.js';
import { isAiEnabled } from './settings.js';
import type { AiUser } from './types.js';

const createOperationSchema = z
  .object({
    type: z.literal('create'),
    path: z.string().min(1).max(200),
    content: z.string()
  })
  .strict();

const updateOperationSchema = z
  .object({
    type: z.literal('update'),
    path: z.string().min(1).max(200),
    content: z.string()
  })
  .strict();

const deleteOperationSchema = z
  .object({
    type: z.literal('delete'),
    path: z.string().min(1).max(200)
  })
  .strict();

const operationSchema = z.discriminatedUnion('type', [
  createOperationSchema,
  updateOperationSchema,
  deleteOperationSchema
]);

export const proposalPayloadSchema = z
  .object({
    summary: z.string().trim().min(1).max(500),
    operations: z.array(operationSchema).min(1).max(20)
  })
  .strict();

export type ProposalOperation = z.infer<typeof operationSchema>;
export type ProposalPayload = z.infer<typeof proposalPayloadSchema>;
export type ProposalStatus = 'pending' | 'applied' | 'rejected' | 'expired' | 'failed';

export interface Proposal {
  id: string;
  userId: string;
  projectId: string;
  conversationId: string | null;
  summary: string;
  operations: ProposalOperation[];
  operationsHash: string;
  approvalPhrase: string;
  requiresStrongApproval: boolean;
  status: ProposalStatus;
  expiresAt: string;
  decidedAt: string | null;
  appliedAt: string | null;
  createdAt: string;
}

export interface ProposalSummary {
  id: string;
  projectId: string;
  conversationId: string | null;
  summary: string;
  operationCount: number;
  paths: string[];
  operationsHash: string;
  approvalPhrase: string;
  requiresStrongApproval: boolean;
  status: ProposalStatus;
  expiresAt: string;
  decidedAt: string | null;
  appliedAt: string | null;
  createdAt: string;
}

interface ProposalRow {
  id: string;
  user_id: string;
  project_id: string;
  conversation_id: string | null;
  summary: string;
  operations_json: string;
  operations_hash: string;
  base_hashes_json: string;
  status: ProposalStatus;
  requires_strong_approval: number;
  expires_at: string;
  decided_at: string | null;
  applied_at: string | null;
  created_at: string;
}

export interface PreparedProposal {
  summary: string;
  operations: ProposalOperation[];
  operationsHash: string;
  baseHashes: Record<string, string>;
  requiresStrongApproval: boolean;
}

const STRONG_APPROVAL_PATH =
  /^(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|Dockerfile|docker-compose.*\.ya?ml)$/i;

function approvalPhrase(hash: string): string {
  return `APROVAR-${hash.slice(0, 8).toUpperCase()}`;
}

function requiresStrongApproval(operations: ProposalOperation[]): boolean {
  if (operations.length > 10) return true;

  return operations.some((operation) => {
    if (operation.type === 'delete') return true;
    if (STRONG_APPROVAL_PATH.test(operation.path)) return true;
    if (operation.path.toLowerCase().startsWith('.github/')) return true;
    return false;
  });
}

/** Canonical form used for hashing, so field order cannot change the hash. */
function canonicalOperations(operations: ProposalOperation[]): unknown[] {
  return operations.map((operation) =>
    operation.type === 'delete'
      ? { type: operation.type, path: operation.path }
      : { type: operation.type, path: operation.path, content: operation.content }
  );
}

export function extractProposal(content: string): {
  raw: string;
  cleaned: string;
} | null {
  const matches = [...content.matchAll(/```xpandz-proposal\s*\n?([\s\S]*?)```/gi)];
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    throw new AppError(
      400,
      'PROPOSAL_MULTIPLE_BLOCKS',
      'A resposta contém mais de uma proposta de alteração.'
    );
  }

  const match = matches[0]!;
  return {
    raw: match[1] ?? '',
    cleaned: content.replace(match[0], '').trim()
  };
}

/**
 * Validates a model proposal against the database and the caller's permissions.
 * This is the authority boundary: nothing the model writes is trusted.
 */
export function prepareProposal(
  db: Database,
  user: AiUser,
  projectId: string,
  payload: ProposalPayload
): PreparedProposal {
  const parsed = proposalPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(400, 'PROPOSAL_INVALID', 'A proposta enviada pela IA é inválida.');
  }

  const seen = new Set<string>();
  let totalBytes = 0;
  const baseHashes: Record<string, string> = {};

  for (const operation of parsed.data.operations) {
    assertCan(user.role, OPERATION_PERMISSION[operation.type]);
    const path = assertPathAllowed(operation.path);

    if (seen.has(path.toLowerCase())) {
      throw new AppError(
        400,
        'PROPOSAL_DUPLICATE_PATH',
        'A proposta contém operações duplicadas para o mesmo arquivo.'
      );
    }
    seen.add(path.toLowerCase());

    if (operation.type !== 'delete') {
      assertContentAllowed(operation.content);
      totalBytes += Buffer.byteLength(operation.content, 'utf8');
      if (totalBytes > 1_000_000) {
        throw new AppError(413, 'PROPOSAL_TOO_LARGE', 'A proposta excede o limite de tamanho.');
      }
    }

    const existing = findFileByPath(db, user.id, projectId, path);

    if (operation.type === 'create' && existing) {
      throw new AppError(
        409,
        'PROPOSAL_CONFLICT',
        `O arquivo ${path} já existe; peça uma atualização em vez de criação.`
      );
    }

    if (operation.type !== 'create' && !existing) {
      throw new AppError(
        409,
        'PROPOSAL_CONFLICT',
        `O arquivo ${path} não existe mais; peça uma nova proposta.`
      );
    }

    if (existing) {
      baseHashes[path] = sha256(existing.content);
    }
  }

  const operations = parsed.data.operations.map((operation) => ({
    ...operation,
    path: assertPathAllowed(operation.path)
  }));

  const operationsHash = sha256(JSON.stringify(canonicalOperations(operations)));

  return {
    summary: parsed.data.summary,
    operations,
    operationsHash,
    baseHashes,
    requiresStrongApproval: requiresStrongApproval(operations)
  };
}

export function createProposal(
  db: Database,
  config: AppConfig,
  input: {
    userId: string;
    projectId: string;
    conversationId: string | null;
    prepared: PreparedProposal;
  }
): Proposal {
  const id = randomId();
  const expiresAt = new Date(
    Date.now() + config.ai.proposalTtlMinutes * 60 * 1000
  ).toISOString();

  execute(
    db,
    `INSERT INTO change_proposals
       (id, user_id, project_id, conversation_id, summary, operations_json,
        operations_hash, base_hashes_json, requires_strong_approval, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.userId,
    input.projectId,
    input.conversationId,
    input.prepared.summary,
    JSON.stringify(input.prepared.operations),
    input.prepared.operationsHash,
    JSON.stringify(input.prepared.baseHashes),
    input.prepared.requiresStrongApproval ? 1 : 0,
    expiresAt
  );

  const proposal = getProposal(db, input.userId, id);
  if (!proposal) throw new Error('Falha ao criar proposta.');
  return proposal;
}

function toProposal(row: ProposalRow): Proposal {
  return {
    id: row.id,
    userId: row.user_id,
    projectId: row.project_id,
    conversationId: row.conversation_id,
    summary: row.summary,
    operations: JSON.parse(row.operations_json) as ProposalOperation[],
    operationsHash: row.operations_hash,
    approvalPhrase: approvalPhrase(row.operations_hash),
    requiresStrongApproval: row.requires_strong_approval === 1,
    status: row.status,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
    appliedAt: row.applied_at,
    createdAt: row.created_at
  };
}

function toSummary(row: ProposalRow): ProposalSummary {
  const operations = JSON.parse(row.operations_json) as ProposalOperation[];
  return {
    id: row.id,
    projectId: row.project_id,
    conversationId: row.conversation_id,
    summary: row.summary,
    operationCount: operations.length,
    paths: operations.map((operation) => operation.path),
    operationsHash: row.operations_hash,
    approvalPhrase: approvalPhrase(row.operations_hash),
    requiresStrongApproval: row.requires_strong_approval === 1,
    status: row.status,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
    appliedAt: row.applied_at,
    createdAt: row.created_at
  };
}

export function expireProposals(db: Database, userId: string): void {
  execute(
    db,
    `UPDATE change_proposals
        SET status = 'expired', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE user_id = ? AND status = 'pending' AND expires_at <= ?`,
    userId,
    new Date().toISOString()
  );
}

export function listProposals(
  db: Database,
  userId: string,
  options: { projectId?: string; status?: ProposalStatus; limit?: number } = {}
): ProposalSummary[] {
  expireProposals(db, userId);

  const limit = Math.min(Math.max(options.limit ?? 30, 1), 100);
  const clauses = ['user_id = ?'];
  const params: Array<string | number> = [userId];

  if (options.projectId) {
    clauses.push('project_id = ?');
    params.push(options.projectId);
  }
  if (options.status) {
    clauses.push('status = ?');
    params.push(options.status);
  }
  params.push(limit);

  return getAll<ProposalRow>(
    db,
    `SELECT * FROM change_proposals
      WHERE ${clauses.join(' AND ')}
      ORDER BY created_at DESC LIMIT ?`,
    ...params
  ).map(toSummary);
}

export function getProposal(
  db: Database,
  userId: string,
  proposalId: string
): Proposal | undefined {
  expireProposals(db, userId);
  const row = getRow<ProposalRow>(
    db,
    'SELECT * FROM change_proposals WHERE id = ? AND user_id = ?',
    proposalId,
    userId
  );
  return row ? toProposal(row) : undefined;
}

export function rejectProposal(
  db: Database,
  user: AiUser,
  proposalId: string,
  ip: string | null
): Proposal {
  const proposal = getProposal(db, user.id, proposalId);
  if (!proposal) {
    throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
  }
  if (proposal.status !== 'pending') {
    throw new AppError(409, 'PROPOSAL_NOT_PENDING', 'Esta proposta não está mais pendente.');
  }

  execute(
    db,
    `UPDATE change_proposals
        SET status = 'rejected', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = ? AND user_id = ? AND status = 'pending'`,
    proposalId,
    user.id
  );

  recordAiAudit(db, {
    event: 'ai.proposal.rejected',
    userId: user.id,
    email: user.email,
    proposalId,
    files: proposal.operations.map((operation) => operation.path),
    approval: { operationsHash: proposal.operationsHash },
    ip
  });

  return getProposal(db, user.id, proposalId) ?? proposal;
}

export interface ApplyResult {
  proposal: Proposal;
  filesChanged: string[];
  tests: { status: 'not_run'; reason: string };
}

export function approveProposal(
  db: Database,
  user: AiUser,
  proposalId: string,
  input: { operationsHash: string; confirmation?: string },
  ip: string | null
): ApplyResult {
  if (!isAiEnabled(db)) {
    throw new AppError(
      503,
      'AI_STOPPED',
      'A IA está temporariamente desativada pelo administrador.'
    );
  }

  const proposal = getProposal(db, user.id, proposalId);
  if (!proposal) {
    throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
  }
  if (proposal.status !== 'pending') {
    throw new AppError(409, 'PROPOSAL_NOT_PENDING', 'Esta proposta não está mais pendente.');
  }
  if (Date.parse(proposal.expiresAt) <= Date.now()) {
    expireProposals(db, user.id);
    throw new AppError(409, 'PROPOSAL_EXPIRED', 'Esta proposta expirou. Gere uma nova.');
  }
  if (!safeEqual(input.operationsHash, proposal.operationsHash)) {
    throw new AppError(
      409,
      'PROPOSAL_HASH_MISMATCH',
      'A proposta mudou ou o hash de aprovação não confere.'
    );
  }
  if (
    proposal.requiresStrongApproval &&
    input.confirmation?.trim().toUpperCase() !== proposal.approvalPhrase
  ) {
    throw new AppError(
      403,
      'STRONG_APPROVAL_REQUIRED',
      `Esta operação exige confirmação explícita: ${proposal.approvalPhrase}`
    );
  }

  const baseRow = getRow<{ base_hashes_json: string }>(
    db,
    'SELECT base_hashes_json FROM change_proposals WHERE id = ? AND user_id = ?',
    proposalId,
    user.id
  );
  const parsedBase = JSON.parse(baseRow?.base_hashes_json ?? '{}') as Record<string, string>;

  // Revalidate every path against the current state before writing anything.
  try {
    for (const operation of proposal.operations) {
      const path = assertPathAllowed(operation.path);
      const existing = findFileByPath(db, user.id, proposal.projectId, path);

      if (operation.type === 'create' && existing) {
        throw new AppError(409, 'PROPOSAL_STALE', `O arquivo ${path} já existe.`);
      }
      if (operation.type !== 'create' && !existing) {
        throw new AppError(409, 'PROPOSAL_STALE', `O arquivo ${path} não existe mais.`);
      }
      if (existing && parsedBase[path] !== sha256(existing.content)) {
        throw new AppError(
          409,
          'PROPOSAL_STALE',
          `O arquivo ${path} foi alterado depois da proposta. Gere uma nova proposta.`
        );
      }
    }
  } catch (error) {
    execute(
      db,
      `UPDATE change_proposals
          SET status = 'failed', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ? AND status = 'pending'`,
      proposalId
    );
    recordAiAudit(db, {
      event: 'ai.proposal.failed',
      userId: user.id,
      email: user.email,
      proposalId,
      files: proposal.operations.map((operation) => operation.path),
      error: error instanceof Error ? error.message : String(error),
      ip
    });
    throw error;
  }

  const filesChanged: string[] = [];

  try {
    withTransaction(db, () => {
      for (const operation of proposal.operations) {
        if (operation.type === 'create') {
          const file = applyCreateFile(db, {
            userId: user.id,
            projectId: proposal.projectId,
            path: operation.path,
            content: operation.content,
            reason: 'proposal',
            proposalId: proposal.id
          });
          filesChanged.push(file.path);
          continue;
        }

        const existing = findFileByPath(db, user.id, proposal.projectId, operation.path);
        if (!existing) {
          throw new AppError(409, 'PROPOSAL_STALE', 'Arquivo desapareceu durante a aplicação.');
        }

        if (operation.type === 'update') {
          const file = applyUpdateFile(db, {
            userId: user.id,
            projectId: proposal.projectId,
            fileId: existing.id,
            content: operation.content,
            reason: 'proposal',
            proposalId: proposal.id
          });
          filesChanged.push(file.path);
          continue;
        }

        const deleted = applyDeleteFile(db, {
          userId: user.id,
          projectId: proposal.projectId,
          fileId: existing.id,
          reason: 'proposal',
          proposalId: proposal.id
        });
        filesChanged.push(deleted.path);
      }

      execute(
        db,
        `UPDATE change_proposals
            SET status = 'applied',
                decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
                applied_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ? AND user_id = ? AND status = 'pending'`,
        proposalId,
        user.id
      );
    });
  } catch (error) {
    execute(
      db,
      `UPDATE change_proposals
          SET status = 'failed', decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE id = ? AND status = 'pending'`,
      proposalId
    );
    recordAiAudit(db, {
      event: 'ai.proposal.apply_failed',
      userId: user.id,
      email: user.email,
      proposalId,
      files: proposal.operations.map((operation) => operation.path),
      error: error instanceof Error ? error.message : String(error),
      ip
    });
    throw error;
  }

  recordAiAudit(db, {
    event: 'ai.proposal.applied',
    userId: user.id,
    email: user.email,
    proposalId,
    files: filesChanged,
    approval: {
      operationsHash: proposal.operationsHash,
      strong: proposal.requiresStrongApproval,
      phraseVerified: proposal.requiresStrongApproval
        ? input.confirmation?.trim().toUpperCase() === proposal.approvalPhrase
        : true
    },
    result: 'applied',
    ip
  });

  const updated = getProposal(db, user.id, proposalId);
  if (!updated) throw new Error('Falha ao carregar proposta aplicada.');

  return {
    proposal: updated,
    filesChanged,
    tests: {
      status: 'not_run',
      reason:
        'Nenhum sandbox isolado está disponível no Passo 2; testes não são executados no servidor.'
    }
  };
}
