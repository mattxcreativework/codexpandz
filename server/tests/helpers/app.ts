import type { Express } from 'express';
import request from 'supertest';
import { createAiEngine } from '../../src/ai/engine.js';
import type { AiProvider } from '../../src/ai/types.js';
import { createApp } from '../../src/app.js';
import type { AppConfig } from '../../src/config/env.js';
import { createDatabase, type Database } from '../../src/db/database.js';
import type { LoginCodeMessage, Mailer } from '../../src/lib/mailer.js';
import { promoteSuperAdmin } from '../../src/modules/users/service.js';
import type { PublicUser } from '../../src/modules/users/types.js';

export class MemoryMailer implements Mailer {
  readonly outbox: LoginCodeMessage[] = [];

  async sendLoginCode(message: LoginCodeMessage): Promise<void> {
    this.outbox.push({ ...message });
  }

  get last(): LoginCodeMessage | undefined {
    return this.outbox.at(-1);
  }
}

export interface TestContext {
  app: Express;
  db: Database;
  mailer: MemoryMailer;
  config: AppConfig;
}

export function buildTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    isProduction: false,
    port: 0,
    appOrigin: 'http://localhost:5173',
    databasePath: ':memory:',
    sessionSecret: 'test-session-secret-with-at-least-32-characters',
    superAdminEmail: 'owner@codexpandz.test',
    sessionTtlDays: 7,
    loginCodeTtlMinutes: 10,
    loginCodeResendSeconds: 0,
    trustProxy: false,
    mailTransport: 'console',
    smtp: null,
    ai: {
      provider: 'mock',
      model: 'mock-local',
      ollamaBaseUrl: 'http://127.0.0.1:11434',
      openAiBaseUrl: 'http://127.0.0.1:8080/v1',
      openAiApiKey: null,
      requestTimeoutMs: 5000,
      maxContextTokens: 2000,
      maxOutputTokens: 400,
      userDailyTokenLimit: 50000,
      conversationTokenLimit: 20000,
      maxMessageChars: 8000,
      maxContextFiles: 4,
      proposalTtlMinutes: 30,
      inputCostPer1k: null,
      outputCostPer1k: null,
      chatRequestsPer15Min: 1000
    },
    ...overrides
  };
}

export function buildTestContext(
  overrides: Partial<AppConfig> = {},
  dependencies: { provider?: AiProvider } = {}
): TestContext {
  const config: AppConfig = buildTestConfig(overrides);

  const db = createDatabase(':memory:');
  const mailer = new MemoryMailer();

  promoteSuperAdmin(db, config.superAdminEmail);

  const ai = dependencies.provider
    ? createAiEngine({ db, config, provider: dependencies.provider })
    : undefined;

  const app = createApp({ config, db, mailer, ai });

  return { app, db, mailer, config };
}

function readSetCookie(headers: string[], name: string): string {
  const entry = headers.find((header) => header.startsWith(`${name}=`));
  if (!entry) {
    throw new Error(`Cookie ${name} não encontrado na resposta.`);
  }
  return decodeURIComponent(entry.slice(name.length + 1).split(';')[0] ?? '');
}

export async function loginAs(context: TestContext, email: string) {
  const agent = request.agent(context.app);

  await agent.post('/api/auth/request-code').send({ email }).expect(200);

  const code = context.mailer.last?.code;
  if (!code) {
    throw new Error('Nenhum código de acesso foi enviado.');
  }

  const response = await agent
    .post('/api/auth/verify-code')
    .send({ email, code })
    .expect(200);

  const headers = (response.headers['set-cookie'] ?? []) as unknown as string[];
  const csrf = readSetCookie(headers, 'cx_csrf');

  return {
    agent,
    csrf,
    user: response.body.user as PublicUser
  };
}
