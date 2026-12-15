import { ipKeyGenerator, rateLimit, type Store } from 'express-rate-limit';
import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';

const WINDOW_MS = 15 * 60 * 1000;

function jsonMessage(code: string, message: string) {
  return { error: { code, message } };
}

interface RateLimitRow {
  hits: number;
  reset_at: number;
}

/**
 * Shared rate-limit store backed by SQLite.
 *
 * Multiple Node processes on the same host share the same database file, so
 * limits survive restarts and are not double-counted per process. For
 * multi-host deployments this must be replaced by a network store (e.g. Redis);
 * see ARCHITECTURE.md. SQLite is not a distributed lock service.
 */
export class SqliteRateLimitStore implements Store {
  readonly localKeys = false;
  private windowMs = WINDOW_MS;

  constructor(
    private readonly db: Database,
    readonly prefix: string
  ) {}

  init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs;
    this.clearExpired();
  }

  private keyFor(key: string): string {
    return `${this.prefix}${key}`;
  }

  increment(key: string): { totalHits: number; resetTime: Date } {
    const now = Date.now();
    const resetAt = now + this.windowMs;

    const row = this.db
      .prepare(
        `INSERT INTO rate_limits (key, hits, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET
           hits = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.hits + 1 END,
           reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
         RETURNING hits, reset_at`
      )
      .get(this.keyFor(key), resetAt, now, now, resetAt) as RateLimitRow | undefined;

    if (!row) {
      throw new Error('Falha ao incrementar o limite de requisições.');
    }

    return { totalHits: row.hits, resetTime: new Date(row.reset_at) };
  }

  decrement(key: string): void {
    this.db
      .prepare('UPDATE rate_limits SET hits = MAX(hits - 1, 0) WHERE key = ?')
      .run(this.keyFor(key));
  }

  resetKey(key: string): void {
    this.db.prepare('DELETE FROM rate_limits WHERE key = ?').run(this.keyFor(key));
  }

  resetAll(): void {
    this.db
      .prepare('DELETE FROM rate_limits WHERE key LIKE ?')
      .run(`${this.prefix}%`);
  }

  clearExpired(): void {
    this.db.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').run(Date.now());
  }

  shutdown(): void {
    // No timers or external connections to release.
  }
}

function userKey(req: { auth?: { user: { id: string } }; ip?: string }): string {
  if (req.auth?.user.id) {
    return `user:${req.auth.user.id}`;
  }
  return ipKeyGenerator(req.ip ?? '0.0.0.0');
}

export function createRateLimiters(db: Database, config: AppConfig) {
  const common = {
    windowMs: WINDOW_MS,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    skip: (req: { method: string }) => req.method === 'OPTIONS'
  };

  return {
    global: rateLimit({
      ...common,
      limit: 1000,
      store: new SqliteRateLimitStore(db, 'cx:global:'),
      message: jsonMessage('RATE_LIMITED', 'Muitas requisições. Tente novamente em alguns minutos.')
    }),
    requestCode: rateLimit({
      ...common,
      limit: 10,
      store: new SqliteRateLimitStore(db, 'cx:auth-code:'),
      message: jsonMessage('RATE_LIMITED', 'Muitas solicitações de código. Aguarde alguns minutos.')
    }),
    verifyCode: rateLimit({
      ...common,
      limit: 20,
      store: new SqliteRateLimitStore(db, 'cx:auth-verify:'),
      message: jsonMessage('RATE_LIMITED', 'Muitas tentativas de verificação. Aguarde alguns minutos.')
    }),
    aiChat: rateLimit({
      ...common,
      limit: config.ai.chatRequestsPer15Min,
      store: new SqliteRateLimitStore(db, 'cx:ai-chat:'),
      keyGenerator: userKey,
      message: jsonMessage(
        'AI_RATE_LIMITED',
        'Muitas solicitações à IA em pouco tempo. Aguarde alguns minutos.'
      )
    }),
    proposal: rateLimit({
      ...common,
      limit: 60,
      store: new SqliteRateLimitStore(db, 'cx:proposal:'),
      keyGenerator: userKey,
      message: jsonMessage(
        'PROPOSAL_RATE_LIMITED',
        'Muitas operações de proposta. Aguarde alguns minutos.'
      )
    })
  };
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;
