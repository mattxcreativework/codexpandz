import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { execute, getRow } from '../db/database.js';
import { randomId } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import type { ProviderUsage } from './types.js';

/**
 * Rough token estimator used only for budgets and when a provider omits usage.
 * Rows created from estimates are marked with `tokens_estimated = 1`; the UI
 * must never present them as provider-reported numbers.
 */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function startOfUtcDay(): string {
  return `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
}

export interface UsageRecord {
  id: string;
  userId: string;
  conversationId: string | null;
  provider: string;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimated: boolean;
  estimatedCostUsd: number | null;
  createdAt: string;
}

interface UsageRow {
  id: string;
  user_id: string;
  conversation_id: string | null;
  provider: string;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  tokens_estimated: number;
  estimated_cost_usd: number | null;
  created_at: string;
}

function toUsage(row: UsageRow): UsageRecord {
  return {
    id: row.id,
    userId: row.user_id,
    conversationId: row.conversation_id,
    provider: row.provider,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    estimated: row.tokens_estimated === 1,
    estimatedCostUsd: row.estimated_cost_usd,
    createdAt: row.created_at
  };
}

export function computeCost(
  config: AppConfig,
  usage: ProviderUsage
): number | null {
  const { inputCostPer1k, outputCostPer1k } = config.ai;
  if (inputCostPer1k === null && outputCostPer1k === null) {
    return null;
  }
  if (usage.inputTokens === null && usage.outputTokens === null) {
    return null;
  }

  const input = ((usage.inputTokens ?? 0) / 1000) * (inputCostPer1k ?? 0);
  const output = ((usage.outputTokens ?? 0) / 1000) * (outputCostPer1k ?? 0);
  return Math.round((input + output) * 1_000_000) / 1_000_000;
}

export function recordUsage(
  db: Database,
  config: AppConfig,
  input: {
    userId: string;
    conversationId: string | null;
    provider: string;
    model: string;
    usage: ProviderUsage;
  }
): UsageRecord {
  const id = randomId();
  execute(
    db,
    `INSERT INTO ai_usage
       (id, user_id, conversation_id, provider, model, input_tokens, output_tokens,
        total_tokens, tokens_estimated, estimated_cost_usd)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.userId,
    input.conversationId,
    input.provider,
    input.model,
    input.usage.inputTokens,
    input.usage.outputTokens,
    input.usage.totalTokens,
    input.usage.estimated ? 1 : 0,
    computeCost(config, input.usage)
  );

  const row = getRow<UsageRow>(db, 'SELECT * FROM ai_usage WHERE id = ?', id);
  if (!row) {
    throw new Error('Falha ao registrar consumo de IA.');
  }
  return toUsage(row);
}

export function getDailyUsageTokens(db: Database, userId: string): number {
  const row = getRow<{ total: number | null }>(
    db,
    `SELECT SUM(COALESCE(total_tokens, 0)) AS total
       FROM ai_usage
      WHERE user_id = ? AND created_at >= ?`,
    userId,
    startOfUtcDay()
  );
  return Number(row?.total ?? 0);
}

export function getConversationUsageTokens(
  db: Database,
  conversationId: string
): number {
  const row = getRow<{ total: number | null }>(
    db,
    `SELECT SUM(COALESCE(total_tokens, 0)) AS total
       FROM ai_usage
      WHERE conversation_id = ?`,
    conversationId
  );
  return Number(row?.total ?? 0);
}

/**
 * Guards against runaway usage before the provider is called. The current
 * request is counted with its estimated input plus the maximum output.
 */
export function assertTokenBudget(
  db: Database,
  config: AppConfig,
  input: {
    userId: string;
    conversationId: string | null;
    estimatedInputTokens: number;
  }
): void {
  const projected = input.estimatedInputTokens + config.ai.maxOutputTokens;
  const daily = getDailyUsageTokens(db, input.userId);

  if (daily + projected > config.ai.userDailyTokenLimit) {
    throw new AppError(
      429,
      'TOKEN_DAILY_LIMIT',
      'Limite diário de tokens da IA atingido. Tente novamente mais tarde.'
    );
  }

  if (input.conversationId) {
    const conversation = getConversationUsageTokens(db, input.conversationId);
    if (conversation + projected > config.ai.conversationTokenLimit) {
      throw new AppError(
        429,
        'TOKEN_CONVERSATION_LIMIT',
        'Limite de tokens desta conversa atingido. Inicie uma nova conversa.'
      );
    }
  }
}

export function usageSummary(
  db: Database,
  config: AppConfig,
  userId: string,
  conversationId: string | null
): {
  dailyTokens: number;
  dailyLimit: number;
  conversationTokens: number | null;
  conversationLimit: number;
  maxContextTokens: number;
  maxOutputTokens: number;
} {
  return {
    dailyTokens: getDailyUsageTokens(db, userId),
    dailyLimit: config.ai.userDailyTokenLimit,
    conversationTokens: conversationId
      ? getConversationUsageTokens(db, conversationId)
      : null,
    conversationLimit: config.ai.conversationTokenLimit,
    maxContextTokens: config.ai.maxContextTokens,
    maxOutputTokens: config.ai.maxOutputTokens
  };
}
