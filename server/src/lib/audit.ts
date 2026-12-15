import type { Database } from '../db/database.js';
import { execute } from '../db/database.js';
import { randomId } from '../lib/crypto.js';
import { logger } from '../lib/logger.js';

interface AuditInput {
  userId?: string | null;
  email?: string | null;
  ip?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Security-relevant events are recorded for traceability.
 * Audit failures must never break the main flow.
 */
export function recordAudit(db: Database, event: string, input: AuditInput = {}): void {
  try {
    execute(
      db,
      `INSERT INTO audit_events (id, event, user_id, email, ip, metadata)
       VALUES (?, ?, ?, ?, ?, ?)`,
      randomId(),
      event,
      input.userId ?? null,
      input.email ?? null,
      input.ip ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null
    );
  } catch (error) {
    logger.error('Falha ao registrar evento de auditoria', {
      event,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
