import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import {
  ConsoleMailer,
  SmtpMailer,
  createMailer,
  type MailTransport
} from '../src/lib/mailer.js';
import { buildTestConfig } from './helpers/app.js';

const smtpConfig = {
  host: 'smtp.example.com',
  port: 587,
  secure: false,
  user: 'user@example.com',
  password: 'secret',
  from: 'CodeXpandz <no-reply@example.com>'
};

describe('serviço de e-mail', () => {
  it('usa console apenas em desenvolvimento', () => {
    const mailer = createMailer(buildTestConfig());
    expect(mailer).toBeInstanceOf(ConsoleMailer);
  });

  it('recusa console em produção', () => {
    const config = buildTestConfig({ nodeEnv: 'production', isProduction: true });
    expect(() => createMailer(config)).toThrow(/produção/);
  });

  it('envia o código por SMTP sem registrar em log', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '1' });
    const transport: MailTransport = { sendMail };
    const mailer = createMailer(
      buildTestConfig({ mailTransport: 'smtp', smtp: smtpConfig }),
      { transport }
    );

    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await mailer.sendLoginCode({
      email: 'destino@example.com',
      code: '123456',
      expiresInMinutes: 10
    });
    log.mockRestore();

    expect(mailer).toBeInstanceOf(SmtpMailer);
    expect(sendMail).toHaveBeenCalledOnce();

    const message = sendMail.mock.calls[0]?.[0] as {
      from: string;
      to: string;
      subject: string;
      text: string;
    };
    expect(message.from).toBe(smtpConfig.from);
    expect(message.to).toBe('destino@example.com');
    expect(message.subject).toContain('código');
    expect(message.text).toContain('123456');
    expect(message.text).toContain('10 minutos');
    expect(log).not.toHaveBeenCalled();
  });

  it('exige SMTP completo quando o transporte é smtp', () => {
    const config = buildTestConfig({ mailTransport: 'smtp', smtp: null });
    expect(() => createMailer(config)).toThrow(/SMTP/);
  });

  it('bloqueia produção sem SMTP configurado', () => {
    const base = {
      NODE_ENV: 'production',
      SESSION_SECRET: 'x'.repeat(32),
      SUPER_ADMIN_EMAIL: 'owner@example.com',
      AI_PROVIDER: 'ollama'
    };

    expect(() => loadConfig(base)).toThrow(/MAIL_TRANSPORT/);

    expect(() =>
      loadConfig({
        ...base,
        MAIL_TRANSPORT: 'smtp',
        AI_PROVIDER: 'ollama'
      })
    ).toThrow(/SMTP_HOST/);
  });

  it('bloqueia o provedor mock em produção', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        SESSION_SECRET: 'x'.repeat(32),
        SUPER_ADMIN_EMAIL: 'owner@example.com',
        MAIL_TRANSPORT: 'smtp',
        SMTP_HOST: 'smtp.example.com',
        AI_PROVIDER: 'mock'
      })
    ).toThrow(/mock/);
  });

  it('aceita produção com SMTP e provedor real', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: 'x'.repeat(32),
      SUPER_ADMIN_EMAIL: 'owner@example.com',
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'smtp.example.com',
      SMTP_USER: 'user@example.com',
      SMTP_PASSWORD: 'secret',
      AI_PROVIDER: 'ollama',
      AI_MODEL: 'llama3.2'
    });

    expect(config.isProduction).toBe(true);
    expect(config.mailTransport).toBe('smtp');
    expect(config.smtp?.host).toBe('smtp.example.com');
    expect(config.ai.provider).toBe('ollama');
  });
});
