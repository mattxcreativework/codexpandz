export type UserRole = 'USER' | 'SUPER_ADMIN';

export interface User {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser extends User {
  projectCount: number;
}

export interface ProjectInput {
  name: string;
  description: string;
}

// ── Xpandz AI ──────────────────────────────────────────────

export interface AiProviderInfo {
  id: string;
  model: string;
  supportsStreaming: boolean;
}

export interface AiEmergencyState {
  enabled: boolean;
  stoppedAt: string | null;
  stoppedBy: string | null;
  reason: string | null;
}

export interface AiUsageSummary {
  dailyTokens: number;
  dailyLimit: number;
  conversationTokens: number | null;
  conversationLimit: number;
  maxContextTokens: number;
  maxOutputTokens: number;
}

export interface AiStatus {
  emergency: AiEmergencyState;
  provider: AiProviderInfo;
  permissions: string[];
  tools: Array<{ name: string; permission: string }>;
  usage: AiUsageSummary;
  runningOperations: number;
  limits: {
    maxMessageChars: number;
    maxContextFiles: number;
    proposalTtlMinutes: number;
  };
}

export interface AiConversation {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider: string | null;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  createdAt: string;
}

export interface AiConversationDetail {
  conversation: AiConversation;
  messages: AiMessage[];
}

export interface AiContextSelection {
  path: string;
  bytes: number;
  truncated: boolean;
  suspicious: boolean;
  redacted: boolean;
}

export interface AiContextInfo {
  projectId: string | null;
  files: AiContextSelection[];
  suspiciousCount: number;
  estimatedTokens: number;
}

export interface AiUsageRecord {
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

export type ProposalOperationType = 'create' | 'update' | 'delete';

export interface ProposalOperation {
  type: ProposalOperationType;
  path: string;
  content?: string;
}

export type ProposalStatus = 'pending' | 'applied' | 'rejected' | 'expired' | 'failed';

export interface AiProposal {
  id: string;
  userId: string;
  projectId: string;
  conversationId: string | null;
  summary: string;
  operations: ProposalOperation[];
  operationsHash: string;
  approvalPhrase: string;
  requiresStrongApproval: boolean;
  status: ProposalStatus;
  expiresAt: string;
  decidedAt: string | null;
  appliedAt: string | null;
  createdAt: string;
}

export interface ProposalSummary {
  id: string;
  projectId: string;
  conversationId: string | null;
  summary: string;
  operationCount: number;
  paths: string[];
  operationsHash: string;
  approvalPhrase: string;
  requiresStrongApproval: boolean;
  status: ProposalStatus;
  expiresAt: string;
  decidedAt: string | null;
  appliedAt: string | null;
  createdAt: string;
}

export interface AiSendResult {
  conversation: AiConversation;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  proposal: AiProposal | null;
  context: AiContextInfo;
  usage: AiUsageRecord;
  provider: AiProviderInfo;
  memory: { trimmed: boolean; estimatedTokens: number };
  warnings: string[];
}

export interface ProjectFileSummary {
  id: string;
  path: string;
  bytes: number;
  updatedAt: string;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  path: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  contentHash: string;
}

export interface FileRevision {
  id: string;
  fileId: string | null;
  path: string;
  content: string;
  contentHash: string;
  reason: 'manual' | 'proposal' | 'rollback';
  proposalId: string | null;
  createdAt: string;
}

export interface AiOperation {
  id: string;
  user_id: string | null;
  conversation_id: string | null;
  kind: 'chat' | 'proposal_apply';
  provider: string | null;
  model: string | null;
  status: 'running' | 'completed' | 'failed' | 'aborted';
  error: string | null;
  started_at: string;
  finished_at: string | null;
}

export interface AiAuditEntry {
  id: string;
  event: string;
  user_id: string | null;
  email: string | null;
  conversation_id: string | null;
  proposal_id: string | null;
  tool: string | null;
  files: string | null;
  approval: string | null;
  result: string | null;
  error: string | null;
  metadata: string | null;
  ip: string | null;
  created_at: string;
}
