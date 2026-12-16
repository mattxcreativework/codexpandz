import type { UserRole } from '../modules/users/types.js';

export type AiPermission =
  | 'ai:chat'
  | 'project:read'
  | 'files:read'
  | 'files:create'
  | 'files:update'
  | 'files:delete'
  | 'proposal:create'
  | 'proposal:approve'
  | 'ai:control'
  | 'audit:read'
  // Reserved permissions without any grantee in Step 2. They document what the
  // platform deliberately does NOT allow yet.
  | 'commands:run'
  | 'tests:run'
  | 'settings:update'
  | 'dependencies:install'
  | 'permissions:update'
  | 'platform:self_modify'
  | 'external:access';

export interface AiUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface ProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderContextFile {
  path: string;
  content: string;
}

export interface ProviderProjectContext {
  id: string;
  name: string;
  description: string;
}

export interface ProviderRequest {
  system: string;
  messages: ProviderMessage[];
  contextBlock: string;
  project: ProviderProjectContext | null;
  availableFiles: string[];
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export interface ProviderUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimated: boolean;
}

export interface ProviderResult {
  provider: string;
  model: string;
  content: string;
  usage: ProviderUsage;
}

export interface AiProvider {
  readonly id: string;
  readonly model: string;
  readonly supportsStreaming: boolean;
  complete(request: ProviderRequest): Promise<ProviderResult>;
}

export class ProviderError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.status = status;
  }
}
