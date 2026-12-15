import type { AdminUser, Project, ProjectInput, User } from '../types';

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

  listUsers: () => request<{ users: AdminUser[] }>('/admin/users')
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) {
    return error.message;
  }
  return 'Algo deu errado. Tente novamente.';
}
