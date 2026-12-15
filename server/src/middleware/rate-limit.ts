import { rateLimit } from 'express-rate-limit';

const WINDOW_MS = 15 * 60 * 1000;

function jsonMessage(code: string, message: string) {
  return { error: { code, message } };
}

/**
 * In-memory rate limiting (per process). Adequate for Step 1 / single instance.
 * A shared store (e.g. Redis) is required before horizontal scaling.
 */
export function createRateLimiters() {
  const common = {
    windowMs: WINDOW_MS,
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    skip: (req: { method: string }) => req.method === 'OPTIONS'
  };

  return {
    global: rateLimit({
      ...common,
      limit: 1000,
      message: jsonMessage('RATE_LIMITED', 'Muitas requisições. Tente novamente em alguns minutos.')
    }),
    requestCode: rateLimit({
      ...common,
      limit: 10,
      message: jsonMessage('RATE_LIMITED', 'Muitas solicitações de código. Aguarde alguns minutos.')
    }),
    verifyCode: rateLimit({
      ...common,
      limit: 20,
      message: jsonMessage('RATE_LIMITED', 'Muitas tentativas de verificação. Aguarde alguns minutos.')
    })
  };
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;
