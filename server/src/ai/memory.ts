import type { Database } from '../db/database.js';
import { getAll } from '../db/database.js';
import { estimateTokens } from './usage.js';
import type { ProviderMessage } from './types.js';

interface MemoryRow {
  role: 'user' | 'assistant';
  content: string;
}

export interface MemoryResult {
  messages: ProviderMessage[];
  estimatedTokens: number;
  trimmed: boolean;
}

/**
 * Explicit, bounded sliding window. Step 2 does not summarize history silently:
 * older messages are dropped from the prompt and the UI is told that trimming
 * happened. This keeps token usage predictable and avoids hidden model memory.
 */
export function loadMemory(
  db: Database,
  conversationId: string,
  maxTokens: number
): MemoryResult {
  const rows = getAll<MemoryRow>(
    db,
    `SELECT role, content FROM messages
      WHERE conversation_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT 80`,
    conversationId
  );

  const selected: ProviderMessage[] = [];
  let used = 0;
  let trimmed = false;

  for (const row of rows) {
    const tokens = estimateTokens(row.content);
    if (used + tokens > maxTokens) {
      trimmed = true;
      continue;
    }
    selected.push({ role: row.role, content: row.content });
    used += tokens;
  }

  if (selected.length === 0 && rows[0]) {
    const text = rows[0].content.slice(0, Math.max(200, maxTokens * 4));
    selected.push({ role: rows[0].role, content: text });
    used = estimateTokens(text);
    trimmed = true;
  }

  selected.reverse();

  return { messages: selected, estimatedTokens: used, trimmed };
}
