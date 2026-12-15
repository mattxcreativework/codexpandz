import type { CookieOptions, NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { execute, getRow } from '../db/database.js';
import { sha256 } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import type { PublicUser, UserRole } from '../modules/users/types.js';
import { toPublicUser } from '../modules/users/types.js';

export const SESSION_COOKIE = 'cx_session';
export const CSRF_COOKIE = 'cx_csrf';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface AuthContext {
  user: PublicUser;
  sessionId: string;
}

interface SessionRow {
  session_id: string;
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  created_at: string;
}

export function resolveSession(db: Database, token: string | undefined): AuthContext | null {
  if (!token) {
    return null;
  }

  const row = getRow<SessionRow>(
    db,
    `SELECT s.id AS session_id, u.id, u.email, u.name, u.role, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.expires_at > ?`,
    sha256(token),
    new Date().toISOString()
  );

  if (!row) {
    return null;
  }

  execute(
    db,
    'UPDATE sessions SET last_used_at = ? WHERE id = ?',
    new Date().toISOString(),
    row.session_id
  );

  return {
    sessionId: row.session_id,
    user: toPublicUser(row)
  };
}

export function requireAuth(db: Database) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    const auth = resolveSession(db, token);

    if (!auth) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Sessão inválida ou expirada. Entre novamente.');
    }

    req.auth = auth;
    next();
  };
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.auth?.user.role !== 'SUPER_ADMIN') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Acesso restrito ao administrador da plataforma.'
    );
  }
  next();
}

export function isSafeMethod(method: string): boolean {
  return SAFE_METHODS.has(method.toUpperCase());
}

export function authCookieOptions(
  config: AppConfig,
  httpOnly: boolean,
  maxAgeMs: number
): CookieOptions {
  return {
    httpOnly,
    secure: config.isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs
  };
}
