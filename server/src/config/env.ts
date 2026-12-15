import { z } from 'zod';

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
}

const envSchema = z.object({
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
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  CLIENT_DIST_PATH: z.string().optional()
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
    trustProxy: data.TRUST_PROXY === 'true',
    clientDistPath: data.CLIENT_DIST_PATH
  };
}
