import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import type { AppConfig, SmtpConfig } from '../config/env.js';

export interface LoginCodeMessage {
  email: string;
  code: string;
  expiresInMinutes: number;
}

/**
 * Mailer abstraction. Real delivery uses SMTP (nodemailer); the console
 * transport exists only for local development.
 *
 * The server refuses to start in production without SMTP configured, and the
 * console transport never receives a production configuration.
 */
export interface Mailer {
  sendLoginCode(message: LoginCodeMessage): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  async sendLoginCode(message: LoginCodeMessage): Promise<void> {
    const line = '─'.repeat(52);
    console.log(
      [
        '',
        line,
        '  CodeXpandz — código de acesso (modo desenvolvimento)',
        `  Para:    ${message.email}`,
        `  Código:  ${message.code}`,
        `  Expira:  ${message.expiresInMinutes} minutos`,
        line,
        ''
      ].join('\n')
    );
  }
}

export interface MailTransport {
  sendMail(options: SendMailOptions): Promise<unknown>;
}

export class SmtpMailer implements Mailer {
  constructor(
    private readonly transport: MailTransport,
    private readonly from: string
  ) {}

  async sendLoginCode(message: LoginCodeMessage): Promise<void> {
    const subject = 'Seu código de acesso ao CodeXpandz';
    const text = [
      `Seu código de acesso é: ${message.code}`,
      '',
      `Ele expira em ${message.expiresInMinutes} minutos e só pode ser usado uma vez.`,
      'Se você não solicitou este código, ignore este e-mail.'
    ].join('\n');

    const html = [
      '<div style="font-family:ui-sans-serif,system-ui,sans-serif;max-width:480px">',
      '<h2 style="margin:0 0 12px">CodeXpandz</h2>',
      '<p>Seu código de acesso é:</p>',
      `<p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${message.code}</p>`,
      `<p>Ele expira em ${message.expiresInMinutes} minutos e só pode ser usado uma vez.</p>`,
      '<p style="color:#666">Se você não solicitou este código, ignore este e-mail.</p>',
      '</div>'
    ].join('');

    await this.transport.sendMail({
      from: this.from,
      to: message.email,
      subject,
      text,
      html
    });
  }
}

export function createSmtpTransport(smtp: SmtpConfig): Transporter {
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user
      ? {
          user: smtp.user,
          pass: smtp.password ?? ''
        }
      : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000
  });
}

export function createMailer(
  config: AppConfig,
  deps: { transport?: MailTransport } = {}
): Mailer {
  if (config.mailTransport === 'smtp') {
    if (!config.smtp) {
      throw new Error('SMTP selecionado, mas a configuração está incompleta.');
    }
    const transport = deps.transport ?? createSmtpTransport(config.smtp);
    return new SmtpMailer(transport, config.smtp.from);
  }

  if (config.isProduction) {
    throw new Error(
      'Transporte de e-mail de desenvolvimento não pode ser usado em produção.'
    );
  }

  return new ConsoleMailer();
}
