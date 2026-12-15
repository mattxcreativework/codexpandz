import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestContext, loginAs } from './helpers/app.js';

describe('proteções de segurança', () => {
  it('aplica cabeçalhos de segurança e não expõe o servidor', async () => {
    const context = buildTestContext();
    const response = await request(context.app).get('/api/health').expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-frame-options']).toBeDefined();
    expect(response.headers['x-request-id']).toBeDefined();
  });

  it('não permite que o usuário altere o próprio papel', async () => {
    const context = buildTestContext();
    const { agent, csrf } = await loginAs(context, 'user@example.com');

    await agent
      .patch('/api/users/me')
      .set('x-csrf-token', csrf)
      .send({ name: 'Tentativa', role: 'SUPER_ADMIN' })
      .expect(400);

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.role).toBe('USER');
  });

  it('bloqueia o painel administrativo para usuários comuns', async () => {
    const context = buildTestContext();
    const { agent } = await loginAs(context, 'user@example.com');

    await agent.get('/api/admin/users').expect(403);
  });

  it('permite que o proprietário consulte usuários', async () => {
    const context = buildTestContext();
    const { agent } = await loginAs(context, context.config.superAdminEmail);

    const response = await agent.get('/api/admin/users').expect(200);
    expect(Array.isArray(response.body.users)).toBe(true);
    expect(response.body.users[0].email).toBe(context.config.superAdminEmail);
  });

  it('rejeita Origin diferente em requisições de escrita', async () => {
    const context = buildTestContext();

    await request(context.app)
      .post('/api/auth/request-code')
      .set('Origin', 'https://evil.example')
      .send({ email: 'user@example.com' })
      .expect(403);
  });

  it('retorna erro genérico sem stack traces', async () => {
    const context = buildTestContext();
    const response = await request(context.app)
      .post('/api/auth/verify-code')
      .send({ email: 'invalido', code: '123' })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });
});
