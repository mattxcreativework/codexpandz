import { ProviderError } from '../types.js';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

function timeoutSignal(ms: number): AbortSignal {
  return AbortSignal.timeout(ms);
}

/**
 * Minimal HTTP client for providers. Errors are normalized and never include
 * response bodies, headers, API keys or prompt content.
 */
export async function postJson(
  url: string,
  body: unknown,
  options: {
    headers?: Record<string, string>;
    timeoutMs: number;
    signal?: AbortSignal;
  }
): Promise<unknown> {
  const timeout = timeoutSignal(options.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([timeout, options.signal])
    : timeout;

  let response: Response;

  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(options.headers ?? {})
      },
      body: JSON.stringify(body),
      signal
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw new ProviderError('ABORTED', 'Requisição de IA interrompida.');
    }
    if (timeout.aborted) {
      throw new ProviderError('TIMEOUT', 'O provedor de IA excedeu o tempo limite.');
    }
    throw new ProviderError(
      'NETWORK_ERROR',
      `Falha de rede ao chamar o provedor de IA: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  if (!response.ok) {
    throw new ProviderError(
      'HTTP_ERROR',
      `O provedor de IA respondeu com status ${response.status}.`,
      response.status
    );
  }

  const declaredLength = Number(response.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    throw new ProviderError('RESPONSE_TOO_LARGE', 'Resposta do provedor muito grande.');
  }

  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    throw new ProviderError('RESPONSE_TOO_LARGE', 'Resposta do provedor muito grande.');
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ProviderError('INVALID_JSON', 'O provedor retornou uma resposta inválida.');
  }
}
