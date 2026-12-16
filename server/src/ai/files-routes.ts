import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Database } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import { recordAiAudit } from './audit.js';
import {
  createFile,
  deleteFile,
  getFile,
  listFileRevisions,
  listFiles,
  updateFileContent
} from './files.js';

const projectParams = z.object({ projectId: z.uuid('Projeto inválido.') }).strict();
const fileParams = z
  .object({ projectId: z.uuid('Projeto inválido.'), fileId: z.uuid('Arquivo inválido.') })
  .strict();

const createFileSchema = z
  .object({
    path: z.string().trim().min(1).max(200),
    content: z.string().default('')
  })
  .strict();

const updateFileSchema = z
  .object({
    content: z.string()
  })
  .strict();

export function projectFilesRouter(db: Database): Router {
  const router = Router({ mergeParams: true });

  router.use(requireAuth(db), csrfProtection);

  router.get('/', validateParams(projectParams), (req: Request, res: Response) => {
    const projectId = String(req.params.projectId);
    res.json({ files: listFiles(db, req.auth!.user.id, projectId) });
  });

  router.post(
    '/',
    validateParams(projectParams),
    validateBody(createFileSchema),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      const { path, content } = req.body as { path: string; content: string };
      const file = createFile(db, { userId: req.auth!.user.id, projectId, path, content });

      recordAiAudit(db, {
        event: 'files.created',
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        files: [file.path],
        tool: 'files.manual',
        ip: req.ip ?? null,
        metadata: { projectId }
      });

      res.status(201).json({ file });
    }
  );

  router.get(
    '/revisions',
    validateParams(projectParams),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      res.json({
        revisions: listFileRevisions(db, {
          userId: req.auth!.user.id,
          projectId,
          limit: 30
        })
      });
    }
  );

  router.get(
    '/:fileId/revisions',
    validateParams(fileParams),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      const fileId = String(req.params.fileId);
      res.json({
        revisions: listFileRevisions(db, {
          userId: req.auth!.user.id,
          projectId,
          fileId,
          limit: 30
        })
      });
    }
  );

  router.get('/:fileId', validateParams(fileParams), (req: Request, res: Response) => {
    const projectId = String(req.params.projectId);
    const fileId = String(req.params.fileId);
    const file = getFile(db, req.auth!.user.id, projectId, fileId);

    if (!file) {
      res.status(404).json({
        error: { code: 'FILE_NOT_FOUND', message: 'Arquivo não encontrado.' }
      });
      return;
    }

    res.json({ file });
  });

  router.patch(
    '/:fileId',
    validateParams(fileParams),
    validateBody(updateFileSchema),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      const fileId = String(req.params.fileId);
      const { content } = req.body as { content: string };
      const file = updateFileContent(db, {
        userId: req.auth!.user.id,
        projectId,
        fileId,
        content
      });

      recordAiAudit(db, {
        event: 'files.updated',
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        files: [file.path],
        tool: 'files.manual',
        ip: req.ip ?? null,
        metadata: { projectId }
      });

      res.json({ file });
    }
  );

  router.delete('/:fileId', validateParams(fileParams), (req: Request, res: Response) => {
    const projectId = String(req.params.projectId);
    const fileId = String(req.params.fileId);
    const file = getFile(db, req.auth!.user.id, projectId, fileId);

    if (!file) {
      res.status(404).json({
        error: { code: 'FILE_NOT_FOUND', message: 'Arquivo não encontrado.' }
      });
      return;
    }

    deleteFile(db, { userId: req.auth!.user.id, projectId, fileId });

    recordAiAudit(db, {
      event: 'files.deleted',
      userId: req.auth!.user.id,
      email: req.auth!.user.email,
      files: [file.path],
      tool: 'files.manual',
      ip: req.ip ?? null,
      metadata: { projectId }
    });

    res.status(204).end();
  });

  return router;
}
