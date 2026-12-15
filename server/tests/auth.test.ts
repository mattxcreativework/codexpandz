import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestContext, loginAs } from './helpers/app.js';

describe('autenticação passwordless', () => {
  it('envia um código de 6 dígitos e autentica com sessão httpOnly', async () => {
    const context = buildTestContext();

    await request(context.app)
      .post('/api/auth/request-code')
      .send({ email: '  User@Example.com ' })
      .expect(200);

    expect(context.mailer.last?.email).toBe('user@example.com');
    const code = context.mailer.last?.code ?? '';
    expect(code).toMatch(/^\d{6}$/);

    const response = await request(context.app)
      .post('/api/auth/verify-code')
      .send({ email: 'user@example.com', code })
      .expect(200);

    expect(response.body.user).toMatchObject({
      email: 'user@example.com',
      role: 'USER',
      name: null
    });

    const headers = (response.headers['set-cookie'] ?? []) as unknown as string[];
    const sessionCookie = headers.find((header) => header.startsWith('cx_session='));

    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Lax');
  });

  it('rejeita código incorreto e invalida após 5 tentativas', async () => {
    const context = buildTestContext();

    await request(context.app)
      .post('/api/auth/request-code')
      .send({ email: 'user@example.com' })
      .expect(200);

    const correctCode = context.mailer.last?.code ?? '';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(context.app)
        .post('/api/auth/verify-code')
        .send({ email: 'user@example.com', code: '000000' === correctCode ? '111111' : '000000' })
        .expect(400);
    }

    await request(context.app)
      .post('/api/auth/verify-code')
      .send({ email: 'user@example.com', code: correctCode })
      .expect(400);
  });

  it('mantém a sessão via cookie e permite logout', async () => {
    const context = buildTestContext();
    const { agent, csrf } = await loginAs(context, 'user@example.com');

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe('user@example.com');

    await agent
      .post('/api/auth/logout')
      .set('x-csrf-token', csrf)
      .expect(204);

    const afterLogout = await agent.get('/api/auth/me').expect(200);
    expect(afterLogout.body.user).toBeNull();
  });

  it('atribui SUPER_ADMIN apenas ao e-mail do proprietário', async () => {
    const context = buildTestContext();

    const owner = await loginAs(context, context.config.superAdminEmail);
    expect(owner.user.role).toBe('SUPER_ADMIN');

    const common = await loginAs(context, 'comum@example.com');
    expect(common.user.role).toBe('USER');
  });

  it('protege rotas privadas sem sessão', async () => {
    const context = buildTestContext();

    await request(context.app).get('/api/projects').expect(401);
    await request(context.app).get('/api/admin/users').expect(401);
  });

  it('exige token CSRF em mutações autenticadas', async () => {
    const context = buildTestContext();
    const { agent } = await loginAs(context, 'user@example.com');

    await agent.post('/api/projects').send({ name: 'Sem CSRF' }).expect(403);
  });
});
