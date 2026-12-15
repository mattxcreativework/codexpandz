import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/database.js';
import type { Mailer } from '../../lib/mailer.js';
import {
  authCookieOptions,
  CSRF_COOKIE,
  requireAuth,
  resolveSession,
  SESSION_COOKIE
} from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import type { RateLimiters } from '../../middleware/rate-limit.js';
import { validateBody } from '../../middleware/validate.js';
import { requestLoginCode, logoutSession, verifyLoginCode } from './service.js';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Informe um e-mail válido.'));

const requestCodeSchema = z.object({ email: emailSchema }).strict();

const verifyCodeSchema = z
  .object({
    email: emailSchema,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'O código deve conter 6 dígitos.')
  })
  .strict();

export interface AuthRouterDeps {
  db: Database;
  config: AppConfig;
  mailer: Mailer;
  limiters: RateLimiters;
}

export function authRouter({ db, config, mailer, limiters }: AuthRouterDeps): Router {
  const router = Router();
  const ttlMs = config.sessionTtlDays * 24 * 60 * 60 * 1000;

  router.post(
    '/request-code',
    limiters.requestCode,
    validateBody(requestCodeSchema),
    async (req: Request, res: Response) => {
      const { email } = req.body as { email: string };

      await requestLoginCode(
        { db, config, mailer },
        { email, ip: req.ip ?? null }
      );

      // The same response is returned regardless of whether the account existed.
      res.json({
        message:
          'Se o e-mail estiver correto, enviaremos um código de acesso para ele.'
      });
    }
  );

  router.post(
    '/verify-code',
    limiters.verifyCode,
    validateBody(verifyCodeSchema),
    (req: Request, res: Response) => {
      const { email, code } = req.body as { email: string; code: string };

      const result = verifyLoginCode(
        { db, config },
        {
          email,
          code,
          ip: req.ip ?? null,
          userAgent: req.get('user-agent') ?? null
        }
      );

      res.cookie(
        SESSION_COOKIE,
        result.sessionToken,
        authCookieOptions(config, true, ttlMs)
      );
      res.cookie(
        CSRF_COOKIE,
        result.csrfToken,
        authCookieOptions(config, false, ttlMs)
      );

      res.json({ user: result.user });
    }
  );

  router.get('/me', (req: Request, res: Response) => {
    const auth = resolveSession(db, req.cookies?.[SESSION_COOKIE] as string | undefined);
    res.json({ user: auth?.user ?? null });
  });

  router.post(
    '/logout',
    requireAuth(db),
    csrfProtection,
    (req: Request, res: Response) => {
      logoutSession(db, req.auth!.sessionId, {
        userId: req.auth!.user.id,
        email: req.auth!.user.email,
        ip: req.ip ?? null
      });

      res.clearCookie(SESSION_COOKIE, {
        path: '/',
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'lax'
      });
      res.clearCookie(CSRF_COOKIE, {
        path: '/',
        secure: config.isProduction,
        sameSite: 'lax'
      });

      res.status(204).end();
    }
  );

  return router;
}
