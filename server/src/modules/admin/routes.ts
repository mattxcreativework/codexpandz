import { Router, type Request, type Response } from 'express';
import type { Database } from '../../db/database.js';
import { recordAudit } from '../../lib/audit.js';
import { requireAuth, requireSuperAdmin } from '../../middleware/auth.js';
import { listUsers } from '../users/service.js';

/**
 * Minimal administration surface for Step 1.
 * Everything is enforced on the backend: only the configured owner account can
 * read this data, and there is no route to change roles or promote users.
 */
export function adminRouter(db: Database): Router {
  const router = Router();

  router.use(requireAuth(db), requireSuperAdmin);

  router.get('/users', (req: Request, res: Response) => {
    recordAudit(db, 'admin.users_viewed', {
      userId: req.auth!.user.id,
      email: req.auth!.user.email,
      ip: req.ip ?? null
    });

    res.json({ users: listUsers(db) });
  });

  return router;
}
