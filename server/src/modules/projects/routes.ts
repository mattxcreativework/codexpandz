import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/database.js';
import { recordAudit } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  updateProject
} from './service.js';

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Informe um nome para o projeto.')
  .max(80, 'O nome deve ter no máximo 80 caracteres.');

const descriptionSchema = z
  .string()
  .trim()
  .max(500, 'A descrição deve ter no máximo 500 caracteres.');

const createProjectSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema.default('')
  })
  .strict();

const updateProjectSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional()
  })
  .strict()
  .refine(
    (value) => value.name !== undefined || value.description !== undefined,
    { message: 'Informe ao menos um campo para atualizar.' }
  );

const projectParamsSchema = z
  .object({ projectId: z.uuid('Projeto inválido.') })
  .strict();

export function projectsRouter(db: Database): Router {
  const router = Router();

  router.use(requireAuth(db), csrfProtection);

  router.get('/', (req: Request, res: Response) => {
    res.json({ projects: listProjects(db, req.auth!.user.id) });
  });

  router.post('/', validateBody(createProjectSchema), (req: Request, res: Response) => {
    const { name, description } = req.body as { name: string; description: string };
    const project = createProject(db, req.auth!.user.id, { name, description });

    recordAudit(db, 'project.created', {
      userId: req.auth!.user.id,
      email: req.auth!.user.email,
      ip: req.ip ?? null,
      metadata: { projectId: project.id }
    });

    res.status(201).json({ project });
  });

  router.get(
    '/:projectId',
    validateParams(projectParamsSchema),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      const project = getProject(db, req.auth!.user.id, projectId);

      if (!project) {
        throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
      }

      res.json({ project });
    }
  );

  router.patch(
    '/:projectId',
    validateParams(projectParamsSchema),
    validateBody(updateProjectSchema),
    (req: Request, res: Response) => {
      const { name, description } = req.body as {
        name?: string;
        description?: string;
      };

      const projectId = String(req.params.projectId);
      const project = updateProject(db, req.auth!.user.id, projectId, {
        name,
        description
      });

      if (!project) {
        throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
      }

      recordAudit(db, 'project.updated', {
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        ip: req.ip ?? null,
        metadata: { projectId: project.id }
      });

      res.json({ project });
    }
  );

  router.delete(
    '/:projectId',
    validateParams(projectParamsSchema),
    (req: Request, res: Response) => {
      const projectId = String(req.params.projectId);
      const deleted = deleteProject(db, req.auth!.user.id, projectId);

      if (!deleted) {
        throw new AppError(404, 'PROJECT_NOT_FOUND', 'Projeto não encontrado.');
      }

      recordAudit(db, 'project.deleted', {
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        ip: req.ip ?? null,
        metadata: { projectId }
      });

      res.status(204).end();
    }
  );

  return router;
}
