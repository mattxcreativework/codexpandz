import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { AppError } from '../lib/errors.js';
import { requireAuth, requireSuperAdmin } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { validateBody } from '../middleware/validate.js';
import type { AiEngine } from './engine.js';

const stopSchema = z
  .object({
    reason: z.string().trim().min(3, 'Informe o motivo da parada.').max(300)
  })
  .strict();

const OPERATION_STATUSES = new Set(['running', 'completed', 'failed', 'aborted']);

function readInt(value: unknown, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new AppError(400, 'INVALID_QUERY', 'Parâmetro numérico inválido.');
  }
  return Math.min(parsed, max);
}

/**
 * Owner-only AI controls. Every route is backed by the same authority checks in
 * `ai:control` and `audit:read`; the UI is not trusted to hide buttons.
 */
export function adminAiRouter(db: Database, config: AppConfig, ai: AiEngine): Router {
  const router = Router();

  router.use(requireAuth(db), requireSuperAdmin, csrfProtection);

  router.get('/status', (req: Request, res: Response) => {
    const status = ai.status({
      id: req.auth!.user.id,
      email: req.auth!.user.email,
      role: req.auth!.user.role
    });

    res.json({
      ...status,
      providerConfig: {
        id: config.ai.provider,
        model: config.ai.model,
        timeoutMs: config.ai.requestTimeoutMs,
        hasApiKey: config.ai.openAiApiKey !== null
      }
    });
  });

  router.post('/stop', validateBody(stopSchema), (req: Request, res: Response) => {
    const { reason } = req.body as { reason: string };
    const state = ai.stop(
      {
        id: req.auth!.user.id,
        email: req.auth!.user.email,
        role: req.auth!.user.role
      },
      reason
    );

    res.json({ emergency: state });
  });

  router.post('/resume', (req: Request, res: Response) => {
    const state = ai.resume({
      id: req.auth!.user.id,
      email: req.auth!.user.email,
      role: req.auth!.user.role
    });

    res.json({ emergency: state });
  });

  router.get('/operations', (req: Request, res: Response) => {
    const status =
      typeof req.query.status === 'string' ? req.query.status : undefined;
    if (status && !OPERATION_STATUSES.has(status)) {
      throw new AppError(400, 'INVALID_QUERY', 'status inválido.');
    }

    res.json({
      operations: ai.listOperations({
        status,
        limit: readInt(req.query.limit, 30, 100)
      })
    });
  });

  router.get('/audit', (req: Request, res: Response) => {
    res.json({
      audit: ai.listAudit({
        limit: readInt(req.query.limit, 50, 200),
        offset:
          req.query.offset === undefined
            ? 0
            : Math.max(0, Math.floor(Number(req.query.offset) || 0))
      })
    });
  });

  return router;
}
