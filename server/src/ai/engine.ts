import type { AppConfig } from '../config/env.js';
import type { Database } from '../db/database.js';
import { AppError } from '../lib/errors.js';
import {
  abortRunningOperations,
  countRunningOperations,
  finishOperation,
  listAiAudit,
  listAiOperations,
  recordAiAudit,
  startOperation,
  type AiAuditRow,
  type AiOperationRow
} from './audit.js';
import {
  autoTitle,
  addMessage,
  getConversation,
  setConversationProject,
  type Conversation,
  type Message
} from './conversations.js';
import {
  buildProjectContext,
  contextToJson,
  type ContextJson
} from './context.js';
import { loadMemory } from './memory.js';
import { assertCan, permissionsFor } from './policy.js';
import { XPANDZ_SYSTEM_PROMPT } from './prompts.js';
import {
  approveProposal,
  createProposal,
  expireProposals,
  extractProposal,
  getProposal,
  listProposals,
  prepareProposal,
  rejectProposal,
  type ApplyResult,
  type Proposal,
  type ProposalStatus,
  type ProposalSummary
} from './proposals.js';
import { createProvider } from './providers/index.js';
import { redactSecrets, sanitizeAuditValue } from './security.js';
import {
  getEmergencyState,
  isAiEnabled,
  resumeAi,
  stopAi,
  type EmergencyState
} from './settings.js';
import { aiTools } from './tools.js';
import {
  assertTokenBudget,
  estimateTokens,
  recordUsage,
  usageSummary,
  type UsageRecord
} from './usage.js';
import type {
  AiProvider,
  AiUser,
  ProviderMessage,
  ProviderUsage
} from './types.js';
import { ProviderError } from './types.js';

const MAX_OUTPUT_CHARS = 120_000;

/** Removes any proposal fence, complete or truncated, from user-facing text. */
function stripProposalBlocks(content: string): string {
  return content.replace(/```xpandz-proposal[\s\S]*?(```|$)/gi, '').trim();
}

export interface SendMessageInput {
  user: AiUser;
  conversationId: string;
  content: string;
  projectId?: string | null;
  selectedFileIds?: string[];
  ip: string | null;
}

export interface SendMessageResult {
  conversation: Conversation;
  userMessage: Message;
  assistantMessage: Message;
  proposal: Proposal | null;
  context: ContextJson;
  usage: UsageRecord;
  provider: { id: string; model: string; supportsStreaming: boolean };
  memory: { trimmed: boolean; estimatedTokens: number };
  warnings: string[];
}

export interface AiStatus {
  emergency: EmergencyState;
  provider: { id: string; model: string; supportsStreaming: boolean };
  permissions: string[];
  tools: Array<{ name: string; permission: string }>;
  usage: ReturnType<typeof usageSummary>;
  runningOperations: number;
  limits: {
    maxMessageChars: number;
    maxContextFiles: number;
    proposalTtlMinutes: number;
  };
}

function normalizeUsage(
  usage: ProviderUsage,
  promptText: string,
  outputText: string
): ProviderUsage {
  const inputTokens = usage.inputTokens ?? estimateTokens(promptText);
  const outputTokens = usage.outputTokens ?? estimateTokens(outputText);
  const totalTokens = usage.totalTokens ?? inputTokens + outputTokens;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    estimated:
      usage.estimated ||
      usage.inputTokens === null ||
      usage.outputTokens === null ||
      usage.totalTokens === null
  };
}

/**
 * Coordinates provider calls, context, memory, proposals, usage and audit.
 * The class holds abort controllers so an administrator can interrupt work
 * that is already in flight.
 */
export class AiEngine {
  private readonly active = new Map<string, AbortController>();
  readonly provider: AiProvider;

  constructor(
    private readonly db: Database,
    private readonly config: AppConfig,
    provider?: AiProvider
  ) {
    this.provider = provider ?? createProvider(config);
  }

  status(user: AiUser): AiStatus {
    const usage = usageSummary(this.db, this.config, user.id, null);
    return {
      emergency: getEmergencyState(this.db),
      provider: {
        id: this.provider.id,
        model: this.provider.model,
        supportsStreaming: this.provider.supportsStreaming
      },
      permissions: [...permissionsFor(user.role)],
      tools: aiTools.list(),
      usage,
      runningOperations: countRunningOperations(this.db),
      limits: {
        maxMessageChars: this.config.ai.maxMessageChars,
        maxContextFiles: this.config.ai.maxContextFiles,
        proposalTtlMinutes: this.config.ai.proposalTtlMinutes
      }
    };
  }

  async sendMessage(input: SendMessageInput): Promise<SendMessageResult> {
    assertCan(input.user.role, 'ai:chat');

    const content = input.content.trim();
    if (!content) {
      throw new AppError(400, 'EMPTY_MESSAGE', 'Escreva uma mensagem para a IA.');
    }
    if (content.length > this.config.ai.maxMessageChars) {
      throw new AppError(
        413,
        'MESSAGE_TOO_LARGE',
        `A mensagem excede o limite de ${this.config.ai.maxMessageChars} caracteres.`
      );
    }

    if (!isAiEnabled(this.db)) {
      throw new AppError(
        503,
        'AI_STOPPED',
        'A IA está temporariamente desativada pelo administrador.'
      );
    }

    const conversation = getConversation(this.db, input.user.id, input.conversationId);
    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversa não encontrada.');
    }

    let projectId = conversation.projectId;
    if (input.projectId && input.projectId !== projectId) {
      if (projectId) {
        throw new AppError(
          400,
          'PROJECT_MISMATCH',
          'Esta conversa já está vinculada a outro projeto.'
        );
      }
      setConversationProject(this.db, input.user.id, conversation.id, input.projectId);
      projectId = input.projectId;
    }

    const context = buildProjectContext(
      this.db,
      this.config,
      input.user,
      projectId,
      {
        query: content,
        selectedFileIds: input.selectedFileIds,
        ip: input.ip
      }
    );

    const historyBudget = Math.max(
      256,
      this.config.ai.maxContextTokens -
        context.estimatedTokens -
        estimateTokens(XPANDZ_SYSTEM_PROMPT) -
        200
    );

    const memory = loadMemory(this.db, conversation.id, historyBudget);
    const providerMessages: ProviderMessage[] = [
      ...memory.messages,
      { role: 'user', content }
    ];

    const promptText = [
      XPANDZ_SYSTEM_PROMPT,
      context.block,
      ...providerMessages.map((message) => message.content)
    ].join('\n');

    assertTokenBudget(this.db, this.config, {
      userId: input.user.id,
      conversationId: conversation.id,
      estimatedInputTokens: estimateTokens(promptText)
    });

    const userMessage = addMessage(this.db, {
      conversationId: conversation.id,
      role: 'user',
      content
    });

    autoTitle(this.db, input.user.id, conversation.id, content);

    const operationId = startOperation(this.db, {
      userId: input.user.id,
      conversationId: conversation.id,
      kind: 'chat',
      provider: this.provider.id,
      model: this.provider.model
    });

    const controller = new AbortController();
    this.active.set(operationId, controller);

    recordAiAudit(this.db, {
      event: 'ai.chat.started',
      userId: input.user.id,
      email: input.user.email,
      conversationId: conversation.id,
      tool: 'xpanz.chat',
      files: context.files.map((file) => file.path),
      ip: input.ip,
      metadata: {
        operationId,
        provider: this.provider.id,
        model: this.provider.model,
        estimatedInputTokens: estimateTokens(promptText),
        contextSuspicious: context.suspiciousCount
      }
    });

    let result: Awaited<ReturnType<AiProvider['complete']>>;

    try {
      result = await this.provider.complete({
        system: XPANDZ_SYSTEM_PROMPT,
        messages: providerMessages,
        contextBlock: context.block,
        project: context.project,
        availableFiles: context.availableFiles,
        maxOutputTokens: this.config.ai.maxOutputTokens,
        signal: controller.signal
      });
    } catch (error) {      finishOperation(
        this.db,
        operationId,
        controller.signal.aborted ? 'aborted' : 'failed',
        error instanceof Error ? error.message : String(error)
      );

      recordAiAudit(this.db, {
        event: 'ai.chat.failed',
        userId: input.user.id,
        email: input.user.email,
        conversationId: conversation.id,
        ip: input.ip,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          operationId,
          provider: this.provider.id,
          code: error instanceof ProviderError ? error.code : 'UNKNOWN'
        }
      });

      if (!isAiEnabled(this.db) || controller.signal.aborted) {
        throw new AppError(
          503,
          'AI_STOPPED',
          'A operação de IA foi interrompida pelo administrador.'
        );
      }
      if (error instanceof ProviderError && error.code === 'TIMEOUT') {
        throw new AppError(504, 'AI_TIMEOUT', 'A IA demorou demais para responder.');
      }
      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        'Não foi possível obter uma resposta da IA. Tente novamente.'
      );
    } finally {
      this.active.delete(operationId);
    }

    if (!isAiEnabled(this.db) || controller.signal.aborted) {
      finishOperation(this.db, operationId, 'aborted', 'Interrompida pelo administrador.');
      recordAiAudit(this.db, {
        event: 'ai.chat.aborted',
        userId: input.user.id,
        email: input.user.email,
        conversationId: conversation.id,
        result: 'aborted',
        ip: input.ip,
        metadata: { operationId }
      });
      throw new AppError(
        503,
        'AI_STOPPED',
        'A operação de IA foi interrompida pelo administrador.'
      );
    }

    if (!result.content.trim()) {
      finishOperation(this.db, operationId, 'failed', 'Resposta vazia do provedor.');
      recordAiAudit(this.db, {
        event: 'ai.chat.failed',
        userId: input.user.id,
        email: input.user.email,
        conversationId: conversation.id,
        error: 'Resposta vazia do provedor.',
        ip: input.ip,
        metadata: { operationId }
      });
      throw new AppError(502, 'AI_EMPTY_RESPONSE', 'A IA retornou uma resposta vazia.');
    }

    const promptFragments = XPANDZ_SYSTEM_PROMPT.split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 24);

    const secrets = [
      this.config.sessionSecret,
      this.config.smtp?.password ?? '',
      this.config.ai.openAiApiKey ?? '',
      XPANDZ_SYSTEM_PROMPT,
      ...promptFragments
    ].filter(Boolean);

    let output = redactSecrets(result.content, secrets);
    let outputRedacted = output !== result.content;

    if (output.length > MAX_OUTPUT_CHARS) {
      output = `${output.slice(0, MAX_OUTPUT_CHARS)}\n… [resposta truncada]`;
      outputRedacted = true;
    }

    if (outputRedacted) {
      recordAiAudit(this.db, {
        event: 'ai.output.redacted',
        userId: input.user.id,
        email: input.user.email,
        conversationId: conversation.id,
        ip: input.ip,
        result: 'redacted',
        metadata: { operationId }
      });
    }

    const warnings: string[] = [];
    let proposal: Proposal | null = null;
    let cleaned = output;

    try {
      const extracted = extractProposal(output);
      if (extracted) {
        cleaned = extracted.cleaned;
        if (!projectId) {
          throw new AppError(
            400,
            'PROJECT_REQUIRED',
            'Vincule a conversa a um projeto antes de propor alterações em arquivos.'
          );
        }
        const payload = JSON.parse(extracted.raw) as unknown;
        const prepared = prepareProposal(
          this.db,
          input.user,
          projectId!,
          payload as Parameters<typeof prepareProposal>[3]
        );
        proposal = createProposal(this.db, this.config, {
          userId: input.user.id,
          projectId: projectId!,
          conversationId: conversation.id,
          prepared
        });

        recordAiAudit(this.db, {
          event: 'ai.proposal.created',
          userId: input.user.id,
          email: input.user.email,
          conversationId: conversation.id,
          proposalId: proposal.id,
          files: prepared.operations.map((operation) => operation.path),
          approval: {
            operationsHash: prepared.operationsHash,
            strong: prepared.requiresStrongApproval
          },
          metadata: { operationId, projectId }
        });
      }
    } catch (error) {
      warnings.push(
        'A IA sugeriu uma alteração, mas a proposta foi descartada por não passar na validação de segurança.'
      );
      cleaned = stripProposalBlocks(output);
      recordAiAudit(this.db, {
        event: 'ai.proposal.denied',
        userId: input.user.id,
        email: input.user.email,
        conversationId: conversation.id,
        ip: input.ip,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          operationId,
          code: error instanceof AppError ? error.code : 'PROPOSAL_INVALID'
        }
      });
    }

    if (proposal && !cleaned) {
      cleaned = `Proposta criada: ${proposal.summary}\n\nRevise e aprove para aplicar as alterações.`;
    }
    if (!cleaned) {
      cleaned = '(A IA não retornou conteúdo textual.)';
    }

    const usage = normalizeUsage(result.usage, promptText, cleaned);
    const usageRecord = recordUsage(this.db, this.config, {
      userId: input.user.id,
      conversationId: conversation.id,
      provider: result.provider,
      model: result.model,
      usage
    });

    const assistantMessage = addMessage(this.db, {
      conversationId: conversation.id,
      role: 'assistant',
      content: cleaned,
      provider: result.provider,
      model: result.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      context: contextToJson(projectId, context)
    });

    finishOperation(this.db, operationId, 'completed');

    recordAiAudit(this.db, {
      event: 'ai.chat.completed',
      userId: input.user.id,
      email: input.user.email,
      conversationId: conversation.id,
      proposalId: proposal?.id ?? null,
      files: context.files.map((file) => file.path),
      result: 'completed',
      ip: input.ip,
      metadata: {
        operationId,
        provider: result.provider,
        model: result.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        tokensEstimated: usage.estimated,
        proposalCreated: Boolean(proposal),
        warnings: warnings.length
      }
    });

    const updated = getConversation(this.db, input.user.id, conversation.id);

    return {
      conversation: updated ?? conversation,
      userMessage,
      assistantMessage,
      proposal,
      context: contextToJson(projectId, context),
      usage: usageRecord,
      provider: {
        id: result.provider,
        model: result.model,
        supportsStreaming: this.provider.supportsStreaming
      },
      memory: {
        trimmed: memory.trimmed,
        estimatedTokens: memory.estimatedTokens
      },
      warnings
    };
  }

  stop(user: AiUser, reason: string): EmergencyState & { abortedOperations: number } {
    assertCan(user.role, 'ai:control');
    const clean = reason.trim();
    if (clean.length < 3) {
      throw new AppError(400, 'STOP_REASON_REQUIRED', 'Informe o motivo da parada de emergência.');
    }

    const state = stopAi(this.db, user.id, clean);
    for (const controller of this.active.values()) {
      controller.abort();
    }
    const abortedOperations = abortRunningOperations(this.db);

    recordAiAudit(this.db, {
      event: 'ai.emergency.stop',
      userId: user.id,
      email: user.email,
      result: 'stopped',
      metadata: { reason: clean, abortedOperations }
    });

    return { ...state, abortedOperations };
  }

  resume(user: AiUser): EmergencyState {
    assertCan(user.role, 'ai:control');
    const state = resumeAi(this.db, user.id);

    recordAiAudit(this.db, {
      event: 'ai.emergency.resume',
      userId: user.id,
      email: user.email,
      result: 'enabled'
    });

    return state;
  }

  listOperations(options: { status?: string; limit: number }): AiOperationRow[] {
    return listAiOperations(this.db, options);
  }

  listAudit(options: { limit: number; offset: number }): AiAuditRow[] {
    return listAiAudit(this.db, options);
  }

  listProposals(
    userId: string,
    options: { projectId?: string; status?: ProposalStatus; limit?: number }
  ): ProposalSummary[] {
    return listProposals(this.db, userId, options);
  }

  getProposal(userId: string, proposalId: string): Proposal | undefined {
    return getProposal(this.db, userId, proposalId);
  }

  rejectProposal(user: AiUser, proposalId: string, ip: string | null): Proposal {
    return rejectProposal(this.db, user, proposalId, ip);
  }

  approveProposal(
    user: AiUser,
    proposalId: string,
    input: { operationsHash: string; confirmation?: string },
    ip: string | null
  ): ApplyResult {
    const result = approveProposal(this.db, user, proposalId, input, ip);
    expireProposals(this.db, user.id);
    return result;
  }

  shutdown(): void {
    for (const controller of this.active.values()) {
      controller.abort();
    }
    this.active.clear();
  }
}

export function createAiEngine(options: {
  db: Database;
  config: AppConfig;
  provider?: AiProvider;
}): AiEngine {
  return new AiEngine(options.db, options.config, options.provider);
}

export { sanitizeAuditValue };
