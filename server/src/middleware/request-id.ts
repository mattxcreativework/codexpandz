import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** Adds a request id used in logs and error responses (never leaks internals). */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get('x-request-id');
  const id = incoming && incoming.length <= 64 ? incoming : randomUUID();

  res.locals.requestId = id;
  res.setHeader('x-request-id', id);
  next();
}
