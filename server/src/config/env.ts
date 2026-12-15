import { z } from 'zod';

export type MailTransportKind = 'console' | 'smtp';
export type AiProviderKind = 'mock' | 'ollama' | 'openai-compatible';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string | null;
  password: string | null;
  from: string;
}

export interface AiConfig {
  provider: AiProviderKind;
  model: string;
  ollamaBaseUrl: string;
  openAiBaseUrl: string;
  openAiApiKey: string | null;
  requestTimeoutMs: number;
  maxContextTokens: number;
  maxOutputTokens: number;
  userDailyTokenLimit: number;
  conversationTokenLimit: number;
  maxMessageChars: number;
  maxContextFiles: number;
  proposalTtlMinutes: number;
  inputCostPer1k: number | null;
  outputCostPer1k: number | null;
  chatRequestsPer15Min: number;
}

/**
 * Typed application configuration, loaded once at startup.
 * Invalid or missing values fail fast — never silently fall back to insecure defaults.
 */
export interface AppConfig {
  nodeEnv: 'development' | 'production' | 'test';
  isProduction: boolean;
  port: number;
  appOrigin: string;
  databasePath: string;
  sessionSecret: string;
  superAdminEmail: string;
  sessionTtlDays: number;
  loginCodeTtlMinutes: number;
  loginCodeResendSeconds: number;
  trustProxy: boolean;
  clientDistPath?: string;
  mailTransport: MailTransportKind;
  smtp: SmtpConfig | null;
  ai: AiConfig;
}

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(4000),
    APP_ORIGIN: z.string().url().default('http://localhost:5173'),
    DATABASE_PATH: z.string().min(1).default('./data/codexpandz.db'),
    SESSION_SECRET: z
      .string()
      .min(32, 'SESSION_SECRET deve ter pelo menos 32 caracteres.'),
    SUPER_ADMIN_EMAIL: z.email('SUPER_ADMIN_EMAIL deve ser um e-mail válido.'),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    LOGIN_CODE_TTL_MINUTES: z.coerce.number().int().min(1).max(30).default(10),
    LOGIN_CODE_RESEND_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    TRUST_PROXY: booleanString,
    CLIENT_DIST_PATH: z.string().optional(),

    // Transactional e-mail. Console output is a development-only transport.
    MAIL_TRANSPORT: z.enum(['console', 'smtp']).default('console'),
    MAIL_FROM: z.string().trim().min(3).default('CodeXpandz <no-reply@codexpandz.local>'),
    SMTP_HOST: z.string().trim().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_SECURE: booleanString,
    SMTP_USER: z.string().trim().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),

    // Xpandz AI. `mock` is an explicit offline provider, never a real model.
    AI_PROVIDER: z.enum(['mock', 'ollama', 'openai-compatible']).default('mock'),
    AI_MODEL: z.string().trim().min(1).default('llama3.2'),
    AI_OLLAMA_BASE_URL: z.string().url().default('http://127.0.0.1:11434'),
    AI_OPENAI_BASE_URL: z.string().url().default('http://127.0.0.1:8080/v1'),
    AI_OPENAI_API_KEY: z.string().min(1).optional(),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(60000),
    AI_MAX_CONTEXT_TOKENS: z.coerce.number().int().min(256).max(32000).default(6000),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(8192).default(1200),
    AI_USER_DAILY_TOKEN_LIMIT: z.coerce.number().int().min(1000).default(50000),
    AI_CONVERSATION_TOKEN_LIMIT: z.coerce.number().int().min(1000).default(20000),
    AI_MAX_MESSAGE_CHARS: z.coerce.number().int().min(500).max(50000).default(8000),
    AI_MAX_CONTEXT_FILES: z.coerce.number().int().min(1).max(20).default(8),
    AI_PROPOSAL_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    AI_INPUT_COST_PER_1K: z.coerce.number().min(0).optional(),
    AI_OUTPUT_COST_PER_1K: z.coerce.number().min(0).optional(),
    AI_CHAT_REQUESTS_PER_15_MIN: z.coerce.number().int().min(1).max(1000).default(60)
  })
  .superRefine((value, ctx) => {
    if (value.MAIL_TRANSPORT === 'smtp' && !value.SMTP_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST é obrigatório quando MAIL_TRANSPORT=smtp.'
      });
    }

    if (value.SMTP_USER && !value.SMTP_PASSWORD) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_PASSWORD'],
        message: 'SMTP_PASSWORD é obrigatório quando SMTP_USER é informado.'
      });
    }

    if (value.NODE_ENV === 'production' && value.MAIL_TRANSPORT !== 'smtp') {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_TRANSPORT'],
        message: 'Em produção, MAIL_TRANSPORT deve ser smtp. Console é apenas desenvolvimento.'
      });
    }

    if (value.NODE_ENV === 'production' && value.AI_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_PROVIDER'],
        message: 'O provedor mock é apenas para desenvolvimento e não pode rodar em produção.'
      });
    }
  });

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  • ${issue.path.join('.') || '(raiz)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuração de ambiente inválida:\n${details}`);
  }

  const data = parsed.data;

  const smtp: SmtpConfig | null =
    data.MAIL_TRANSPORT === 'smtp'
      ? {
          host: data.SMTP_HOST!,
          port: data.SMTP_PORT,
          secure: data.SMTP_SECURE,
          user: data.SMTP_USER ?? null,
          password: data.SMTP_PASSWORD ?? null,
          from: data.MAIL_FROM
        }
      : null;

  return {
    nodeEnv: data.NODE_ENV,
    isProduction: data.NODE_ENV === 'production',
    port: data.PORT,
    appOrigin: data.APP_ORIGIN.replace(/\/+$/, ''),
    databasePath: data.DATABASE_PATH,
    sessionSecret: data.SESSION_SECRET,
    superAdminEmail: data.SUPER_ADMIN_EMAIL.trim().toLowerCase(),
    sessionTtlDays: data.SESSION_TTL_DAYS,
    loginCodeTtlMinutes: data.LOGIN_CODE_TTL_MINUTES,
    loginCodeResendSeconds: data.LOGIN_CODE_RESEND_SECONDS,
    trustProxy: data.TRUST_PROXY,
    clientDistPath: data.CLIENT_DIST_PATH,
    mailTransport: data.MAIL_TRANSPORT,
    smtp,
    ai: {
      provider: data.AI_PROVIDER,
      model: data.AI_PROVIDER === 'mock' ? 'mock-local' : data.AI_MODEL,
      ollamaBaseUrl: data.AI_OLLAMA_BASE_URL.replace(/\/+$/, ''),
      openAiBaseUrl: data.AI_OPENAI_BASE_URL.replace(/\/+$/, ''),
      openAiApiKey: data.AI_OPENAI_API_KEY ?? null,
      requestTimeoutMs: data.AI_REQUEST_TIMEOUT_MS,
      maxContextTokens: data.AI_MAX_CONTEXT_TOKENS,
      maxOutputTokens: data.AI_MAX_OUTPUT_TOKENS,
      userDailyTokenLimit: data.AI_USER_DAILY_TOKEN_LIMIT,
      conversationTokenLimit: data.AI_CONVERSATION_TOKEN_LIMIT,
      maxMessageChars: data.AI_MAX_MESSAGE_CHARS,
      maxContextFiles: data.AI_MAX_CONTEXT_FILES,
      proposalTtlMinutes: data.AI_PROPOSAL_TTL_MINUTES,
      inputCostPer1k: data.AI_INPUT_COST_PER_1K ?? null,
      outputCostPer1k: data.AI_OUTPUT_COST_PER_1K ?? null,
      chatRequestsPer15Min: data.AI_CHAT_REQUESTS_PER_15_MIN
    }
  };
}
