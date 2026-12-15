import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/database.js';
import { recordAudit } from '../../lib/audit.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';
import { toPublicUser } from './types.js';
import { updateUserName } from './service.js';

const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(80, 'O nome deve ter no máximo 80 caracteres.')
  })
  .strict();

export function usersRouter(db: Database): Router {
  const router = Router();

  router.patch(
    '/me',
    requireAuth(db),
    csrfProtection,
    validateBody(updateProfileSchema),
    (req: Request, res: Response) => {
      const { name } = req.body as { name: string };
      const user = updateUserName(db, req.auth!.user.id, name.length > 0 ? name : null);

      recordAudit(db, 'user.profile_updated', {
        userId: user.id,
        email: user.email,
        ip: req.ip ?? null
      });

      res.json({ user: toPublicUser(user) });
    }
  );

  return router;
}
