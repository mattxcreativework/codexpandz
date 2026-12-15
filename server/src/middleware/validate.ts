import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { AppError } from '../lib/errors.js';

export function validateBody(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Dados inválidos.',
        result.error.issues.map((issue) => ({
          field: issue.path.join('.') || '(corpo)',
          message: issue.message
        }))
      );
    }
    req.body = result.data as Record<string, unknown>;
    next();
  };
}

export function validateParams(schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Parâmetros inválidos.',
        result.error.issues.map((issue) => ({
          field: issue.path.join('.') || '(params)',
          message: issue.message
        }))
      );
    }
    next();
  };
}
