import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { AppError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import type { RateLimiters } from '../middleware/rate-limit.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { recordAiAudit } from './audit.js';
import {
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  listMessages,
  renameConversation
} from './conversations.js';
import type { AiEngine } from './engine.js';
import { assertProjectAccess } from './files.js';
import type { ProposalStatus } from './proposals.js';

const conversationParams = z.object({ conversationId: z.uuid('Conversa inválida.') }).strict();
const proposalParams = z.object({ proposalId: z.uuid('Proposta inválida.') }).strict();

const createConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    projectId: z.uuid('Projeto inválido.').nullable().optional()
  })
  .strict();

const renameSchema = z.object({ title: z.string().trim().min(1).max(120) }).strict();

const sendMessageSchema = z
  .object({
    content: z.string().min(1).max(50_000),
    projectId: z.uuid('Projeto inválido.').optional(),
    selectedFileIds: z.array(z.uuid('Arquivo inválido.')).max(20).optional()
  })
  .strict();

const approveSchema = z
  .object({
    operationsHash: z.string().regex(/^[a-f0-9]{64}$/, 'Hash de operações inválido.'),
    confirmation: z.string().trim().max(80).optional()
  })
  .strict();

const rejectSchema = z.object({}).strict();

const PROPOSAL_STATUSES = new Set<ProposalStatus>([
  'pending',
  'applied',
  'rejected',
  'expired',
  'failed'
]);

function optionalUuid(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !z.uuid().safeParse(value).success) {
    throw new AppError(400, 'INVALID_QUERY', `${field} inválido.`);
  }
  return value;
}

function readLimit(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AppError(400, 'INVALID_QUERY', 'Limite inválido.');
  }
  return Math.min(parsed, max);
}

export interface AiRouterDeps {
  db: Database;
  config: AppConfig;
  ai: AiEngine;
  limiters: RateLimiters;
}

export function aiRouter({ db, ai, limiters }: AiRouterDeps): Router {
  const router = Router();

  router.use(requireAuth(db), csrfProtection);

  router.get('/status', (req: Request, res: Response) => {
    res.json(ai.status(req.auth!.user));
  });

  router.get('/conversations', (req: Request, res: Response) => {
    const projectId = optionalUuid(req.query.projectId, 'projectId');
    if (projectId) {
      assertProjectAccess(db, req.auth!.user.id, projectId);
    }

    res.json({
      conversations: listConversations(db, req.auth!.user.id, { projectId })
    });
  });

  router.post('/conversations', validateBody(createConversationSchema), (req: Request, res: Response) => {
    const { title, projectId } = req.body as {
      title?: string;
      projectId?: string | null;
    };

    const conversation = createConversation(db, req.auth!.user.id, {
      title,
      projectId: projectId ?? null
    });

    recordAiAudit(db, {
      event: 'ai.conversation.created',
      userId: req.auth!.user.id,
      email: req.auth!.user.email,
      conversationId: conversation.id,
      ip: req.ip ?? null,
      metadata: { projectId: conversation.projectId }
    });

    res.status(201).json({ conversation });
  });

  router.get('/conversations/:conversationId', validateParams(conversationParams), (req: Request, res: Response) => {
    const conversationId = String(req.params.conversationId);
    const conversation = getConversation(db, req.auth!.user.id, conversationId);

    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
    }

    res.json({
      conversation,
      messages: listMessages(db, req.auth!.user.id, conversationId)
    });
  });

  router.patch(
    '/conversations/:conversationId',
    validateParams(conversationParams),
    validateBody(renameSchema),
    (req: Request, res: Response) => {
      const conversationId = String(req.params.conversationId);
      const { title } = req.body as { title: string };
      const conversation = renameConversation(
        db,
        req.auth!.user.id,
        conversationId,
        title
      );

      recordAiAudit(db, {
        event: 'ai.conversation.renamed',
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        conversationId,
        ip: req.ip ?? null
      });

      res.json({ conversation });
    }
  );

  router.delete(
    '/conversations/:conversationId',
    validateParams(conversationParams),
    (req: Request, res: Response) => {
      const conversationId = String(req.params.conversationId);
      deleteConversation(db, req.auth!.user.id, conversationId);

      recordAiAudit(db, {
        event: 'ai.conversation.deleted',
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        conversationId,
        ip: req.ip ?? null
      });

      res.status(204).end();
    }
  );

  router.post(
    '/conversations/:conversationId/messages',
    limiters.aiChat,
    validateParams(conversationParams),
    validateBody(sendMessageSchema),
    async (req: Request, res: Response) => {
      const conversationId = String(req.params.conversationId);
      const { content, projectId, selectedFileIds } = req.body as {
        content: string;
        projectId?: string;
        selectedFileIds?: string[];
      };

      const result = await ai.sendMessage({
        user: req.auth!.user,
        conversationId,
        content,
        projectId,
        selectedFileIds,
        ip: req.ip ?? null
      });

      res.status(201).json(result);
    }
  );

  router.get('/proposals', (req: Request, res: Response) => {
    const projectId = optionalUuid(req.query.projectId, 'projectId');
    if (projectId) {
      assertProjectAccess(db, req.auth!.user.id, projectId);
    }

    const status =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    if (status && !PROPOSAL_STATUSES.has(status as ProposalStatus)) {
      throw new AppError(400, 'INVALID_QUERY', 'status inválido.');
    }

    res.json({
      proposals: ai.listProposals(req.auth!.user.id, {
        projectId,
        status: status as ProposalStatus | undefined,
        limit: readLimit(req.query.limit, 30, 100)
      })
    });
  });

  router.get('/proposals/:proposalId', validateParams(proposalParams), (req: Request, res: Response) => {
    const proposalId = String(req.params.proposalId);
    const proposal = ai.getProposal(req.auth!.user.id, proposalId);

    if (!proposal) {
      throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposta não encontrada.');
    }

    res.json({ proposal });
  });

  router.post(
    '/proposals/:proposalId/approve',
    limiters.proposal,
    validateParams(proposalParams),
    validateBody(approveSchema),
    (req: Request, res: Response) => {
      const proposalId = String(req.params.proposalId);
      const { operationsHash, confirmation } = req.body as {
        operationsHash: string;
        confirmation?: string;
      };

      const result = ai.approveProposal(
        req.auth!.user,
        proposalId,
        { operationsHash, confirmation },
        req.ip ?? null
      );

      res.json(result);
    }
  );

  router.post(
    '/proposals/:proposalId/reject',
    limiters.proposal,
    validateParams(proposalParams),
    validateBody(rejectSchema),
    (req: Request, res: Response) => {
      const proposalId = String(req.params.proposalId);
      const proposal = ai.rejectProposal(req.auth!.user, proposalId, req.ip ?? null);
      res.json({ proposal });
    }
  );

  return router;
}
