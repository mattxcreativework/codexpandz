# CodeXpandz — AI Architecture

Documento técnico do **Passo 2**: como a Xpandz AI é montada, onde ficam as
fronteiras de confiança e por que cada peça existe. Complementa
[`ARCHITECTURE.md`](./ARCHITECTURE.md) (fundação) e
[`AI_SAFETY.md`](./AI_SAFETY.md) (modelo de ameaças da IA).

> Regra de ouro: **o modelo propõe, o servidor valida, o humano aprova.**
> Nenhuma linha deste documento depende de o modelo “se comportar”.

---

## 1. Visão geral

```
┌──────────────────────────────────────────────────────────────┐
│ Browser (React 19)                                           │
│ ChatPage · ProjectPage (chat/files/proposals) · AdminAiPanel │
└───────────────┬──────────────────────────────────────────────┘
                │ HTTP/JSON + cookie de sessão + CSRF
┌───────────────▼──────────────────────────────────────────────┐
│ Express 5 · /api/ai · /api/projects/:id/files · /api/admin/ai│
│ auth → CSRF → rate limit → Zod → AiEngine                    │
└───────────────┬──────────────────────────────────────────────┘
                │
┌───────────────▼──────────────────────────────────────────────┐
│ AiEngine (server/src/ai/engine.ts)                           │
│                                                              │
│  policy → context → memory → usage → provider → security     │
│     │         │         │        │         │        │        │
│     └──── proposals ← extract ← output ←───┘        │        │
│                    │                                │        │
│                 audit (append-only) ←───────────────┘        │
└───────────────┬──────────────────────────────────────────────┘
                │
┌───────────────▼──────────────┐   ┌──────────────────────────┐
│ SQLite (node:sqlite)         │   │ Provider adapter          │
│ conversations · messages     │   │ mock · ollama ·           │
│ project_files · revisions    │   │ openai-compatible         │
│ proposals · usage · audit    │   └──────────────────────────┘
└──────────────────────────────┘
```

O frontend nunca fala direto com um provedor de IA. Chaves, base URLs e
timeouts ficam apenas no processo do servidor.

## 2. Módulos

| Arquivo | Responsabilidade |
|---|---|
| `ai/engine.ts` | Orquestra o fluxo completo, mantém `AbortController` por operação e aplica o abort da parada de emergência. |
| `ai/providers/*` | Adaptadores finos: `mock` (offline explícito), `ollama` (local) e `openai-compatible` (qualquer `/chat/completions`). |
| `ai/context.ts` | Smart Context: seleção por relevância ou escolha explícita, orçamento de tokens, redaction e detecção de injeção. |
| `ai/memory.ts` | Histórico da conversa com corte por orçamento; nunca envia a conversa inteira sem limite. |
| `ai/proposals.ts` | Extração do bloco de proposta, validação Zod, hash das operações, expiração, aplicação transacional. |
| `ai/files.ts` | Workspace virtual de arquivos por projeto, revisões e regras de caminho. |
| `ai/policy.ts` | Matriz de autoridade do backend. Sem rota para alterá-la em runtime. |
| `ai/security.ts` | Heurísticas de prompt injection, redaction de segredos e sanitização de auditoria. |
| `ai/usage.ts` | Orçamento de tokens antes da chamada, registro por requisição e custo opcional. |
| `ai/audit.ts` | Eventos e operações append-only; não existe update/delete pela aplicação. |
| `ai/settings.ts` | Estado da parada de emergência persistido no banco (vale para todos os processos). |
| `ai/tools.ts` | Ferramentas somente-leitura expostas ao modelo (listar/ler arquivos do projeto). |
| `ai/routes.ts` | Rotas do usuário: conversas, mensagens, propostas. |
| `ai/files-routes.ts` | CRUD de arquivos e revisões do projeto. |
| `ai/admin-routes.ts` | Rotas do proprietário: status, stop/resume, operações e auditoria. |

## 3. Fluxo de uma mensagem

1. **Autenticação e CSRF** — mesmas camadas do Passo 1.
2. **Rate limit dedicado** — `AI_CHAT_REQUESTS_PER_15_MIN` por usuário
   (store compartilhado em SQLite).
3. **Validação Zod** — conteúdo, `projectId`, `selectedFileIds`.
4. **Autoridade** — `assertCan(role, 'ai:chat')`; papel não é confiado ao corpo.
5. **Emergência** — `isAiEnabled()` lê o banco; se parada, `503 AI_STOPPED`.
6. **Posse** — conversa e projeto filtrados por `user_id`. Projeto de terceiros
   responde `404`.
7. **Smart Context** — monta o bloco `<untrusted_context>` com arquivos
   selecionados, já redigidos e truncados.
8. **Memória** — carrega o histórico que cabe no orçamento restante.
9. **Orçamento** — `assertTokenBudget` projeta entrada + saída máxima contra os
   limites diário e da conversa **antes** de chamar o provedor.
10. **Operação** — abre linha em `ai_operations` e registra `ai.chat.started`.
11. **Provedor** — chamada com timeout e `AbortSignal`.
12. **Saída** — redaction de segredos e de fragmentos do system prompt, limite de
    caracteres e remoção do bloco de proposta do texto visível.
13. **Proposta** — se houver bloco válido, valida caminhos/permissões/hashes e
    grava como `pending`. Proposta inválida é descartada com aviso e auditoria
    `ai.proposal.denied`.
14. **Persistência** — mensagens, uso e `ai.chat.completed` (ou `failed` /
    `aborted`).

## 4. Provedores

Contrato em `ai/types.ts`:

```ts
interface AiProvider {
  id: string;
  model: string;
  supportsStreaming: boolean;
  complete(request: ProviderRequest): Promise<ProviderResult>;
}
```

- **`mock`** — não faz rede, não finge ser modelo real e responde dizendo isso.
  Só é permitido fora de produção (o boot falha com `AI_PROVIDER=mock` em
  `NODE_ENV=production`).
- **`ollama`** — `POST {AI_OLLAMA_BASE_URL}/api/chat`, local e gratuito.
- **`openai-compatible`** — `POST {AI_OPENAI_BASE_URL}/chat/completions` com
  `Authorization` montado **somente no servidor**.

O `ProviderResult` carrega tokens quando o provedor os informa. Quando não
informa, o servidor estima e marca `tokens_estimated = 1`; a UI mostra o número
sem alegar que é contagem oficial.

Streaming ainda **não** está implementado; `supportsStreaming` é `false` nos três
adaptadores atuais e a UI não simula digitação do modelo.

## 5. Smart Context

- Apenas arquivos do projeto ativo, sempre com `user_id` na query.
- Sem seleção explícita: ranking por termos da mensagem no caminho (peso 8) e no
  conteúdo (peso 2), com desempate por atualização.
- Limite rígido de `AI_MAX_CONTEXT_FILES` arquivos e
  `AI_MAX_CONTEXT_TOKENS` tokens; cada arquivo recebe uma cota e é truncado com
  marcador explícito.
- Caminhos sensíveis (`.env`, chaves, bancos, logs, `.git`, `node_modules`,
  `.ssh`) são excluídos do contexto **e** do workspace.
- Segredos conhecidos (`SESSION_SECRET`, senha SMTP, API key) são substituídos
  por `[REDACTED]` antes de sair do servidor.
- Conteúdo com sinais de prompt injection é marcado (`suspicious="true"`), o
  bloco ganha um aviso e o evento `ai.context.selected` registra a contagem.
- Tags internas (`<untrusted_context>`, `<file>`) são neutralizadas e um
  boundary aleatório impede fechar o bloco por dentro.

## 6. Memória

`loadMemory` percorre as mensagens da conversa da mais recente para a mais antiga
até o orçamento de histórico. O retorno informa `trimmed` e `estimatedTokens`,
exibidos no resultado da API. Não existe resumo automático de conversas longas
nesta etapa — o corte é explícito.

## 7. Propostas

Formato no texto do modelo:

````text
```xpandz-proposal
{
  "summary": "Criar README.md",
  "operations": [
    { "type": "create", "path": "README.md", "content": "# ..." }
  ]
}
```
````

Regras aplicadas pelo servidor (`proposalPayloadSchema`, `.strict()`):

- `summary` de 1–500 caracteres; 1–20 operações.
- Apenas `create`, `update` e `delete`; nenhum campo extra é aceito (não há
  `command`, `permission`, `url` ou `env`).
- Caminho relativo, sem `..`, sem absoluto, sem nome reservado do Windows.
- `update`/`delete` exigem que o arquivo exista no momento da proposta e que o
  hash do conteúdo não tenha mudado até a aprovação.
- Permissão por operação vem de `OPERATION_PERMISSION` na matriz do backend.
- `operationsHash = sha256(canonical(operations))` amarra a aprovação exatamente
  ao que foi mostrado ao usuário.
- Exclusões, `package.json`, lockfiles, Docker e `.github/**` exigem a frase
  forte `APROVAR-XXXXXXXX` derivada do hash.
- TTL padrão de 30 minutos; propostas expiradas passam a `expired` e não podem
  ser aplicadas.
- Aplicação roda em uma transação: revisão + gravação por arquivo + status
  `applied`. Falha no meio não deixa estado parcial.

**A IA não tem rota para aprovar, rejeitar ou aplicar.** A aprovação exige a
sessão do usuário, CSRF, `operationsHash` e, quando aplicável, a frase forte.

## 8. Workspace de arquivos

Os arquivos vivem em SQLite (`project_files`), não no filesystem do servidor.
Isso elimina path traversal real e dispensa permissões de escrita do processo.

- Limites: 200 KB por arquivo, 2 MB por projeto, 200 caracteres no caminho.
- Toda escrita gera linha em `project_file_revisions` com hash e motivo
  (`manual`, `proposal`, `rollback`).
- O CRUD manual também é auditado (`files.created/updated/deleted`).

## 9. Limites e custo

| Limite | Variável | Padrão |
|---|---|---|
| Tokens de contexto | `AI_MAX_CONTEXT_TOKENS` | 6000 |
| Tokens de saída | `AI_MAX_OUTPUT_TOKENS` | 1200 |
| Tokens por usuário/dia | `AI_USER_DAILY_TOKEN_LIMIT` | 50000 |
| Tokens por conversa | `AI_CONVERSATION_TOKEN_LIMIT` | 20000 |
| Caracteres por mensagem | `AI_MAX_MESSAGE_CHARS` | 8000 |
| Arquivos no contexto | `AI_MAX_CONTEXT_FILES` | 8 |
| TTL da proposta | `AI_PROPOSAL_TTL_MINUTES` | 30 |
| Requisições de chat/15 min | `AI_CHAT_REQUESTS_PER_15_MIN` | 60 |

Custo em dólar só é calculado se `AI_INPUT_COST_PER_1K` e/ou
`AI_OUTPUT_COST_PER_1K` forem configurados. Sem eles, `estimatedCostUsd` é
`null` — o produto não inventa economia.

## 10. Auditoria

`ai_audit_events` é append-only, garantido por triggers no SQLite que rejeitam
`UPDATE` e `DELETE`. Cada evento guarda ator, conversa, proposta, arquivos,
resultado, erro, metadados sanitizados e IP. `ai_operations` registra início,
fim, status e erro de cada chamada, incluindo abortos.

Eventos principais: `ai.chat.started/completed/failed/aborted`,
`ai.context.selected`, `ai.proposal.created/denied/applied/rejected`,
`ai.emergency.stop/resume`, `ai.output.redacted`, `ai.conversation.*` e
`files.*`.

## 11. Parada de emergência

O estado fica em `app_settings` (chave `ai.emergency`). `stop`:

1. valida `ai:control` no backend;
2. exige motivo (3–300 caracteres);
3. persiste o estado **antes** de abortar;
4. aborta todos os `AbortController` em andamento;
5. marca operações `running` como `aborted`;
6. audita `ai.emergency.stop`.

Como o estado está no banco, uma segunda instância no mesmo arquivo SQLite
também para. A retomada é explícita e auditada. Não há auto-resume por tempo.

## 12. O que ainda não existe

- Streaming de tokens.
- Execução de código, terminal, testes ou sandbox.
- Edição de arquivos reais do repositório hospedeiro.
- Ferramentas de escrita para o modelo (o modelo só propõe; quem escreve é o
  código de aplicação após aprovação).
- Resumo/compactação automática de conversas longas.
- Rate limit distribuído entre hosts diferentes (SQLite cobre múltiplos
  processos no mesmo host; Redis está documentado como evolução).
