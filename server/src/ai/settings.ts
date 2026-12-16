import type { Database } from '../db/database.js';
import { execute, getRow, withTransaction } from '../db/database.js';

export interface EmergencyState {
  enabled: boolean;
  stoppedAt: string | null;
  stoppedBy: string | null;
  reason: string | null;
}

function readSetting(db: Database, key: string): string | null {
  const row = getRow<{ value: string }>(
    db,
    'SELECT value FROM ai_settings WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

function writeSetting(
  db: Database,
  key: string,
  value: string,
  updatedBy: string | null
): void {
  execute(
    db,
    `INSERT INTO ai_settings (key, value, updated_by)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_by = excluded.updated_by,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    key,
    value,
    updatedBy
  );
}

/** The database is the source of truth, so every process sees the stop. */
export function isAiEnabled(db: Database): boolean {
  return readSetting(db, 'ai.enabled') !== '0';
}

export function getEmergencyState(db: Database): EmergencyState {
  return {
    enabled: isAiEnabled(db),
    stoppedAt: readSetting(db, 'ai.stopped_at'),
    stoppedBy: readSetting(db, 'ai.stopped_by'),
    reason: readSetting(db, 'ai.stop_reason')
  };
}

export function stopAi(db: Database, adminUserId: string, reason: string): EmergencyState {
  const stoppedAt = new Date().toISOString();

  withTransaction(db, () => {
    writeSetting(db, 'ai.enabled', '0', adminUserId);
    writeSetting(db, 'ai.stopped_at', stoppedAt, adminUserId);
    writeSetting(db, 'ai.stopped_by', adminUserId, adminUserId);
    writeSetting(db, 'ai.stop_reason', reason.slice(0, 300), adminUserId);
  });

  return getEmergencyState(db);
}

export function resumeAi(db: Database, adminUserId: string): EmergencyState {
  withTransaction(db, () => {
    writeSetting(db, 'ai.enabled', '1', adminUserId);
    writeSetting(db, 'ai.stopped_at', '', adminUserId);
    writeSetting(db, 'ai.stopped_by', '', adminUserId);
    writeSetting(db, 'ai.stop_reason', '', adminUserId);
  });

  return getEmergencyState(db);
}
