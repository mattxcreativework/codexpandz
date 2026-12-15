import type { NextFunction, Request, Response } from 'express';
import { isAppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

interface BodyParserError extends Error {
  type?: string;
  status?: number;
  statusCode?: number;
}

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' }
  });
}

/**
 * Central error handler. Client-facing messages are intentionally generic for
 * unexpected failures; details stay in server logs, correlated by request id.
 */
export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  const requestId = res.locals.requestId as string | undefined;

  if (isAppError(error)) {
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
        requestId
      }
    });
    return;
  }

  const parserError = error as BodyParserError;

  if (parserError?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Corpo da requisição inválido.',
        requestId
      }
    });
    return;
  }

  if (parserError?.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Requisição muito grande.',
        requestId
      }
    });
    return;
  }

  logger.error('Erro não tratado', {
    requestId,
    error: error instanceof Error ? error.message : String(error),
    ...(process.env.NODE_ENV !== 'production' && error instanceof Error
      ? { stack: error.stack }
      : {})
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Erro interno. Tente novamente mais tarde.',
      requestId
    }
  });
}
