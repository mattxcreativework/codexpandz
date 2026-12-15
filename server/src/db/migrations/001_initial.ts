import { schemaSql } from '../schema.js';
import type { Migration } from './types.js';

/**
 * 001 — baseline schema shipped in Step 1.
 * Re-running is harmless (everything is IF NOT EXISTS), and existing databases
 * are recorded as already applied instead of being re-executed.
 */
export const migration001: Migration = {
  id: 1,
  name: 'initial_schema',
  sql: schemaSql,
  baselineIfPresent: 'users'
};
