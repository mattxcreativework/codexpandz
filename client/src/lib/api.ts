import type {
  AdminUser,
  AiAuditEntry,
  AiConversation,
  AiConversationDetail,
  AiOperation,
  AiProposal,
  AiSendResult,
  AiStatus,
  FileRevision,
  Project,
  ProjectFile,
  ProjectFileSummary,
  ProjectInput,
  ProposalStatus,
  ProposalSummary,
  User
} from '../types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const part = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith(prefix));

  return part ? decodeURIComponent(part.slice(prefix.length)) : null;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);

  if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (!SAFE_METHODS.has(method)) {
    const csrfToken = readCookie('cx_csrf');
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      method,
      headers,
      credentials: 'include'
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Não foi possível conectar ao servidor. Verifique sua conexão.'
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errorBody = payload as
      | { error?: { code?: string; message?: string; details?: unknown } }
      | null;

    throw new ApiError(
      response.status,
      errorBody?.error?.code ?? 'UNKNOWN_ERROR',
      errorBody?.error?.message ?? 'Algo deu errado. Tente novamente.',
      errorBody?.error?.details
    );
  }

  return payload as T;
}

export const api = {
  requestCode: (email: string) =>
    request<{ message: string }>('/auth/request-code', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),

  verifyCode: (email: string, code: string) =>
    request<{ user: User }>('/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code })
    }),

  me: () => request<{ user: User | null }>('/auth/me'),

  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  updateProfile: (name: string) =>
    request<{ user: User }>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ name })
    }),

  listProjects: () => request<{ projects: Project[] }>('/projects'),

  getProject: (projectId: string) =>
    request<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}`),

  createProject: (input: ProjectInput) =>
    request<{ project: Project }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  updateProject: (projectId: string, input: Partial<ProjectInput>) =>
    request<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),

  deleteProject: (projectId: string) =>
    request<void>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE'
    }),

  listUsers: () => request<{ users: AdminUser[] }>('/admin/users'),

  // ── Xpandz AI ────────────────────────────────────────────

  aiStatus: () => request<AiStatus>('/ai/status'),

  listConversations: (projectId?: string) =>
    request<{ conversations: AiConversation[] }>(
      `/ai/conversations${projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''}`
    ),

  createConversation: (input: { title?: string; projectId?: string | null }) =>
    request<{ conversation: AiConversation }>('/ai/conversations', {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  getConversation: (conversationId: string) =>
    request<AiConversationDetail>(
      `/ai/conversations/${encodeURIComponent(conversationId)}`
    ),

  renameConversation: (conversationId: string, title: string) =>
    request<{ conversation: AiConversation }>(
      `/ai/conversations/${encodeURIComponent(conversationId)}`,
      { method: 'PATCH', body: JSON.stringify({ title }) }
    ),

  deleteConversation: (conversationId: string) =>
    request<void>(`/ai/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE'
    }),

  sendMessage: (
    conversationId: string,
    input: { content: string; projectId?: string; selectedFileIds?: string[] }
  ) =>
    request<AiSendResult>(
      `/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  listProposals: (options: { projectId?: string; status?: ProposalStatus } = {}) => {
    const params = new URLSearchParams();
    if (options.projectId) params.set('projectId', options.projectId);
    if (options.status) params.set('status', options.status);
    const query = params.toString();
    return request<{ proposals: ProposalSummary[] }>(
      `/ai/proposals${query ? `?${query}` : ''}`
    );
  },

  getProposal: (proposalId: string) =>
    request<{ proposal: AiProposal }>(
      `/ai/proposals/${encodeURIComponent(proposalId)}`
    ),

  approveProposal: (
    proposalId: string,
    input: { operationsHash: string; confirmation?: string }
  ) =>
    request<{
      proposal: AiProposal;
      filesChanged: string[];
      tests: { status: string; reason: string };
    }>(`/ai/proposals/${encodeURIComponent(proposalId)}/approve`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),

  rejectProposal: (proposalId: string) =>
    request<{ proposal: AiProposal }>(
      `/ai/proposals/${encodeURIComponent(proposalId)}/reject`,
      { method: 'POST', body: JSON.stringify({}) }
    ),

  listFiles: (projectId: string) =>
    request<{ files: ProjectFileSummary[] }>(
      `/projects/${encodeURIComponent(projectId)}/files`
    ),

  getFile: (projectId: string, fileId: string) =>
    request<{ file: ProjectFile }>(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`
    ),

  createFile: (projectId: string, input: { path: string; content: string }) =>
    request<{ file: ProjectFile }>(
      `/projects/${encodeURIComponent(projectId)}/files`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  updateFile: (projectId: string, fileId: string, content: string) =>
    request<{ file: ProjectFile }>(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`,
      { method: 'PATCH', body: JSON.stringify({ content }) }
    ),

  deleteFile: (projectId: string, fileId: string) =>
    request<void>(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE' }
    ),

  listRevisions: (projectId: string, fileId: string) =>
    request<{ revisions: FileRevision[] }>(
      `/projects/${encodeURIComponent(projectId)}/files/${encodeURIComponent(fileId)}/revisions`
    ),

  adminAiStatus: () =>
    request<
      AiStatus & {
        providerConfig: {
          id: string;
          model: string;
          timeoutMs: number;
          hasApiKey: boolean;
        };
      }
    >('/admin/ai/status'),

  stopAi: (reason: string) =>
    request<{ emergency: AiStatus['emergency'] & { abortedOperations: number } }>(
      '/admin/ai/stop',
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),

  resumeAi: () =>
    request<{ emergency: AiStatus['emergency'] }>('/admin/ai/resume', {
      method: 'POST',
      body: JSON.stringify({})
    }),

  listAiOperations: (status?: string) =>
    request<{ operations: AiOperation[] }>(
      `/admin/ai/operations${status ? `?status=${encodeURIComponent(status)}` : ''}`
    ),

  listAiAudit: (limit = 50) =>
    request<{ audit: AiAuditEntry[] }>(`/admin/ai/audit?limit=${limit}`)
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return 'Algo deu errado. Tente novamente.';
}
