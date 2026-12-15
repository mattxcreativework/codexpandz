import type { NextFunction, Request, Response } from 'express';
import { safeEqual } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { CSRF_COOKIE, isSafeMethod } from './auth.js';

/**
 * CSRF protection using the double-submit cookie pattern:
 * the browser sends the `cx_csrf` cookie automatically and the SPA mirrors it
 * in the `x-csrf-token` header. Cross-site requests cannot read the cookie.
 * Combined with SameSite=Lax cookies and the Origin check.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (isSafeMethod(req.method)) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE] as string | undefined;
  const headerToken = req.get('x-csrf-token');

  if (!cookieToken || !headerToken || !safeEqual(cookieToken, headerToken)) {
    throw new AppError(
      403,
      'CSRF_INVALID',
      'Token CSRF inválido. Recarregue a página e tente novamente.'
    );
  }

  next();
}
