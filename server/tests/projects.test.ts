import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestContext, loginAs } from './helpers/app.js';

describe('projetos', () => {
  it('cria, lista, atualiza e exclui um projeto', async () => {
    const context = buildTestContext();
    const { agent, csrf } = await loginAs(context, 'user@example.com');

    const created = await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: 'Meu projeto', description: 'Descrição inicial' })
      .expect(201);

    expect(created.body.project).toMatchObject({
      name: 'Meu projeto',
      description: 'Descrição inicial'
    });

    const projectId = created.body.project.id as string;

    const list = await agent.get('/api/projects').expect(200);
    expect(list.body.projects).toHaveLength(1);

    const updated = await agent
      .patch(`/api/projects/${projectId}`)
      .set('x-csrf-token', csrf)
      .send({ name: 'Nome atualizado' })
      .expect(200);

    expect(updated.body.project.name).toBe('Nome atualizado');
    expect(updated.body.project.description).toBe('Descrição inicial');

    await agent
      .delete(`/api/projects/${projectId}`)
      .set('x-csrf-token', csrf)
      .expect(204);

    const afterDelete = await agent.get('/api/projects').expect(200);
    expect(afterDelete.body.projects).toHaveLength(0);
  });

  it('isola projetos entre usuários (sem IDOR)', async () => {
    const context = buildTestContext();

    const alice = await loginAs(context, 'alice@example.com');
    const created = await alice.agent
      .post('/api/projects')
      .set('x-csrf-token', alice.csrf)
      .send({ name: 'Projeto privado' })
      .expect(201);

    const projectId = created.body.project.id as string;

    const bob = await loginAs(context, 'bob@example.com');

    await bob.agent.get(`/api/projects/${projectId}`).expect(404);
    await bob.agent
      .patch(`/api/projects/${projectId}`)
      .set('x-csrf-token', bob.csrf)
      .send({ name: 'Invasão' })
      .expect(404);
    await bob.agent
      .delete(`/api/projects/${projectId}`)
      .set('x-csrf-token', bob.csrf)
      .expect(404);

    const bobProjects = await bob.agent.get('/api/projects').expect(200);
    expect(bobProjects.body.projects).toHaveLength(0);

    const aliceProjects = await alice.agent.get('/api/projects').expect(200);
    expect(aliceProjects.body.projects[0].name).toBe('Projeto privado');
  });

  it('valida os dados no backend', async () => {
    const context = buildTestContext();
    const { agent, csrf } = await loginAs(context, 'user@example.com');

    await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: '' })
      .expect(400);

    await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: 'x'.repeat(81) })
      .expect(400);

    await agent
      .post('/api/projects')
      .set('x-csrf-token', csrf)
      .send({ name: 'Válido', extra: 'não permitido' })
      .expect(400);

    await agent.get('/api/projects').expect(200);
  });

  it('retorna 404 para projeto inexistente', async () => {
    const context = buildTestContext();
    const { agent } = await loginAs(context, 'user@example.com');

    await agent
      .get('/api/projects/00000000-0000-4000-8000-000000000000')
      .expect(404);
  });
});
