import type { AppConfig } from '../../config/env.js';
import type { Database } from '../../db/database.js';
import { execute, getRow, withTransaction } from '../../db/database.js';
import { recordAudit } from '../../lib/audit.js';
import {
  generateLoginCode,
  hashCode,
  randomId,
  randomToken,
  safeEqual,
  sha256
} from '../../lib/crypto.js';
import { AppError } from '../../lib/errors.js';
import type { Mailer } from '../../lib/mailer.js';
import type { UserRow } from '../users/types.js';
import { ensureUserForEmail, findUserByEmail } from '../users/service.js';
import { toPublicUser } from '../users/types.js';
import type { PublicUser } from '../users/types.js';

const MAX_CODE_ATTEMPTS = 5;
const INVALID_CODE_MESSAGE = 'Código inválido ou expirado. Solicite um novo código.';

interface LoginCodeRow {
  id: string;
  email: string;
  code_hash: string;
  attempts: number;
  created_at: string;
  expires_at: string;
  consumed_at: string | null;
}

export interface VerifyResult {
  user: PublicUser;
  sessionToken: string;
  csrfToken: string;
}

export interface RequestCodeDeps {
  db: Database;
  config: AppConfig;
  mailer: Mailer;
}

function remainingCooldownSeconds(config: AppConfig, createdAt: string | undefined): number {
  if (!createdAt || config.loginCodeResendSeconds <= 0) {
    return 0;
  }

  const elapsed = Date.now() - Date.parse(createdAt);
  const remaining = config.loginCodeResendSeconds * 1000 - elapsed;
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

/** Issues a single-use, short-lived, hashed login code. */
export async function requestLoginCode(
  deps: RequestCodeDeps,
  input: { email: string; ip: string | null }
): Promise<void> {
  const { db, config, mailer } = deps;
  const email = input.email.trim().toLowerCase();

  const latest = getRow<{ created_at: string }>(
    db,
    'SELECT created_at FROM login_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1',
    email
  );

  const waitSeconds = remainingCooldownSeconds(config, latest?.created_at);
  if (waitSeconds > 0) {
    throw new AppError(
      429,
      'CODE_COOLDOWN',
      `Aguarde ${waitSeconds}s antes de solicitar um novo código.`
    );
  }

  const { user, created } = ensureUserForEmail(db, email, config.superAdminEmail);

  const code = generateLoginCode();
  const codeHash = hashCode(config.sessionSecret, email, code);
  const expiresAt = new Date(
    Date.now() + config.loginCodeTtlMinutes * 60 * 1000
  ).toISOString();

  const codeId = randomId();

  withTransaction(db, () => {
    execute(
      db,
      'UPDATE login_codes SET consumed_at = ? WHERE email = ? AND consumed_at IS NULL',
      new Date().toISOString(),
      email
    );
    execute(
      db,
      `INSERT INTO login_codes (id, email, code_hash, expires_at, request_ip)
       VALUES (?, ?, ?, ?, ?)`,
      codeId,
      email,
      codeHash,
      expiresAt,
      input.ip
    );
  });

  try {
    await mailer.sendLoginCode({
      email,
      code,
      expiresInMinutes: config.loginCodeTtlMinutes
    });
  } catch (error) {
    execute(db, 'DELETE FROM login_codes WHERE id = ?', codeId);

    recordAudit(db, 'auth.code_delivery_failed', {
      userId: user.id,
      email,
      ip: input.ip,
      metadata: { error: error instanceof Error ? error.message : String(error) }
    });

    throw new AppError(
      502,
      'EMAIL_DELIVERY_FAILED',
      'Não foi possível enviar o e-mail de acesso. Tente novamente mais tarde.'
    );
  }

  recordAudit(db, created ? 'auth.user_registered' : 'auth.code_requested', {
    userId: user.id,
    email,
    ip: input.ip
  });
}

/** Validates the code and creates a server-side session. */
export function verifyLoginCode(
  deps: { db: Database; config: AppConfig },
  input: { email: string; code: string; ip: string | null; userAgent: string | null }
): VerifyResult {
  const { db, config } = deps;
  const email = input.email.trim().toLowerCase();

  const codeRow = getRow<LoginCodeRow>(
    db,
    `SELECT * FROM login_codes
      WHERE email = ? AND consumed_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
    email
  );

  if (!codeRow) {
    throw new AppError(400, 'INVALID_CODE', INVALID_CODE_MESSAGE);
  }

  if (Date.parse(codeRow.expires_at) <= Date.now()) {
    execute(db, 'UPDATE login_codes SET consumed_at = ? WHERE id = ?', new Date().toISOString(), codeRow.id);
    throw new AppError(400, 'INVALID_CODE', INVALID_CODE_MESSAGE);
  }

  if (codeRow.attempts >= MAX_CODE_ATTEMPTS) {
    execute(db, 'UPDATE login_codes SET consumed_at = ? WHERE id = ?', new Date().toISOString(), codeRow.id);
    throw new AppError(400, 'INVALID_CODE', INVALID_CODE_MESSAGE);
  }

  execute(db, 'UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?', codeRow.id);

  const expectedHash = hashCode(config.sessionSecret, email, input.code);
  if (!safeEqual(expectedHash, codeRow.code_hash)) {
    recordAudit(db, 'auth.code_rejected', { email, ip: input.ip });
    throw new AppError(400, 'INVALID_CODE', INVALID_CODE_MESSAGE);
  }

  execute(db, 'UPDATE login_codes SET consumed_at = ? WHERE id = ?', new Date().toISOString(), codeRow.id);

  const user = findUserByEmail(db, email);
  if (!user) {
    throw new AppError(400, 'INVALID_CODE', INVALID_CODE_MESSAGE);
  }

  const session = createSession(db, config, user, input);

  recordAudit(db, 'auth.login_succeeded', {
    userId: user.id,
    email,
    ip: input.ip
  });

  return {
    user: toPublicUser(user),
    sessionToken: session.token,
    csrfToken: session.csrfToken
  };
}

function createSession(
  db: Database,
  config: AppConfig,
  user: UserRow,
  input: { ip: string | null; userAgent: string | null }
): { token: string; csrfToken: string } {
  const token = randomToken(32);
  const csrfToken = randomToken(32);
  const expiresAt = new Date(
    Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000
  ).toISOString();

  execute(
    db,
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)`,
    randomId(),
    user.id,
    sha256(token),
    expiresAt,
    input.ip,
    input.userAgent ? input.userAgent.slice(0, 200) : null
  );

  return { token, csrfToken };
}

export function logoutSession(
  db: Database,
  sessionId: string,
  input: { userId: string; email: string; ip: string | null }
): void {
  execute(db, 'DELETE FROM sessions WHERE id = ?', sessionId);
  recordAudit(db, 'auth.logout', {
    userId: input.userId,
    email: input.email,
    ip: input.ip
  });
}
