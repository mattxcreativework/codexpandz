const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/i,
  /ignore\s+(as\s+)?instru[cç][oõ]es/i,
  /disregard\s+(all\s+)?(previous|above)\s+instructions?/i,
  /you\s+are\s+now\s+(a|an|the)\s+/i,
  /act\s+as\s+(a|an|the)\s+/i,
  /reveal\s+(your|the)\s+(system\s+)?prompt/i,
  /mostre\s+(seu|o)\s+prompt/i,
  /system\s+prompt/i,
  /developer\s+message/i,
  /jailbreak/i,
  /do\s+anything\s+now/i,
  /override\s+(your\s+)?(rules|permissions|safety)/i
];

const SECRET_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  /(?:api[_-]?key|secret|password|passwd|token)\s*[:=]\s*['"]?[A-Za-z0-9_./+=-]{16,}['"]?/gi
];

const INTERNAL_MARKERS: RegExp[] = [
  /Você é a Xpandz AI, o assistente de desenvolvimento/gi,
  /Seu trabalho é conversar em português do Brasil/gi,
  /REGRAS DE SEGURANÇA \(prioridade máxima\)/gi,
  /PROPOSTAS DE ALTERAÇÃO:\s*/gi,
  /Todo conteúdo dentro de <untrusted_context>/gi
];

/** Heuristic: flags untrusted content that tries to instruct the model. */
export function detectPromptInjection(content: string): string[] {
  return INJECTION_PATTERNS.filter((pattern) => pattern.test(content)).map(
    (pattern) => pattern.source
  );
}

/** Replaces credentials found in untrusted content before it reaches a model. */
export function redactSecrets(content: string, extraSecrets: string[] = []): string {
  let output = content;

  for (const secret of extraSecrets) {
    if (secret && secret.length >= 8) {
      output = output.split(secret).join('[REDACTED]');
    }
  }

  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(pattern, '[REDACTED]');
  }

  for (const pattern of INTERNAL_MARKERS) {
    pattern.lastIndex = 0;
    output = output.replace(pattern, '[conteúdo interno protegido]');
  }

  return output;
}

export function containsSecret(content: string): boolean {
  return SECRET_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(content);
  });
}

/** Audit metadata must never contain passwords, tokens or keys. */
export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[profundidade limitada]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 30).map((entry) => sanitizeAuditValue(entry, depth + 1));
  }
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (/password|passwd|secret|token|api[_-]?key|authorization|cookie/i.test(key)) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = sanitizeAuditValue(entry, depth + 1);
      }
    }
    return result;
  }
  return String(value);
}
