import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors.js';
import { isSafeMethod } from './auth.js';

/**
 * Rejects state-changing requests whose Origin does not match the configured
 * application origin. Requests without an Origin header (non-browser clients)
 * still need a valid session + CSRF token for authenticated routes.
 */
export function originCheck(allowedOrigin: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (isSafeMethod(req.method)) {
      next();
      return;
    }

    const origin = req.get('origin');
    if (origin && origin !== allowedOrigin) {
      throw new AppError(403, 'ORIGIN_NOT_ALLOWED', 'Origem da requisição não permitida.');
    }

    next();
  };
}
