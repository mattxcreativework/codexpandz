export interface LoginCodeMessage {
  email: string;
  code: string;
  expiresInMinutes: number;
}

/**
 * Mailer abstraction. Step 1 ships a console transport for local development.
 * A real transactional e-mail provider (SMTP/API) must be implemented before
 * any public deployment — the server refuses to start in production without one.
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
