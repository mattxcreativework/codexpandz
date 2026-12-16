import { estimateTokens } from '../usage.js';
import type { AiProvider, ProviderRequest, ProviderResult } from '../types.js';

function extractPath(message: string): string {
  const explicit = message.match(/arquivo\s+["'`]?([A-Za-z0-9._/-]+)/i);
  if (explicit?.[1]) return explicit[1];

  const readme = message.match(/\b(README(?:\.[a-z]+)?)\b/i);
  if (readme?.[1]) return readme[1];

  return 'README.md';
}

function proposalContent(projectName: string, projectDescription: string): string {
  return [
    `# ${projectName}`,
    '',
    projectDescription || 'Projeto criado no CodeXpandz.',
    '',
    '## Sobre',
    '',
    'Este arquivo foi proposto pela Xpandz AI em modo de demonstração local.',
    'Revise o conteúdo antes de aprovar a proposta.',
    ''
  ].join('\n');
}

/**
 * Explicit offline provider. It never calls a network service and never claims
 * to be a real model: responses say so and the UI shows `mock-local`.
 */
export class MockProvider implements AiProvider {
  readonly id = 'mock';
  readonly model = 'mock-local';
  readonly supportsStreaming = false;

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    const lastUser = [...request.messages]
      .reverse()
      .find((message) => message.role === 'user')?.content ?? '';

    const asksForFile =
      /(crie|criar|adicione|adicionar|atualize|atualizar|corrija|corrigir|refatore|remova|exclua)\b.{0,60}(arquivo|readme|\.md|\.ts|\.js|\.css|\.json)/i.test(
        lastUser
      ) || /\bREADME\b/i.test(lastUser);

    const projectName = request.project?.name ?? 'Projeto sem nome';
    const projectDescription = request.project?.description ?? '';
    let text = [
      'Estou rodando no provedor **mock local** — nenhum modelo externo foi chamado.',
      '',
      request.project
        ? `Projeto ativo: **${projectName}**.`
        : 'Nenhum projeto selecionado; esta é uma conversa geral.',
      '',
      'Para usar um modelo real e gratuito, configure `AI_PROVIDER=ollama` e rode o Ollama localmente.'
    ].join('\n');

    let proposalBlock = '';

    if (asksForFile) {
      const path = extractPath(lastUser);
      const exists = request.availableFiles.includes(path);
      const content = proposalContent(projectName, projectDescription);
      const operations = [
        exists
          ? { type: 'update', path, content }
          : { type: 'create', path, content }
      ];

      const proposal = {
        summary: `${exists ? 'Atualizar' : 'Criar'} ${path} com a descrição do projeto`,
        operations
      };

      proposalBlock = [
        '```xpandz-proposal',
        JSON.stringify(proposal, null, 2),
        '```'
      ].join('\n');

      text += [
        '',
        '',
        `Preparei uma proposta para ${exists ? 'atualizar' : 'criar'} \`${path}\`. ` +
          'Ela só será aplicada depois da sua aprovação.'
      ].join('\n');
    }

    const content = proposalBlock ? `${text}\n\n${proposalBlock}` : text;

    return {
      provider: this.id,
      model: this.model,
      content,
      usage: {
        inputTokens: estimateTokens(
          `${request.system}\n${request.contextBlock}\n${request.messages
            .map((message) => message.content)
            .join('\n')}`
        ),
        outputTokens: estimateTokens(content),
        totalTokens:
          estimateTokens(
            `${request.system}\n${request.contextBlock}\n${request.messages
              .map((message) => message.content)
              .join('\n')}`
          ) + estimateTokens(content),
        estimated: true
      }
    };
  }
}
