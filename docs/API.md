# API — CodeXpandz (Passos 1 e 2)

Base: `/api` (em dev, o Vite faz proxy para `http://localhost:4000`).

## Formato de erro

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [{ "field": "name", "message": "Informe um nome para o projeto." }],
    "requestId": "6f1c..."
  }
}
```

Erros internos nunca expõem stack traces. O `requestId` correlaciona com os logs.

## Autenticação

Cookies usados:

- `cx_session` — token de sessão (`HttpOnly`, `SameSite=Lax`, `Secure` em produção).
- `cx_csrf` — token CSRF legível pelo JS; enviar em `X-CSRF-Token` nas escritas.

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| POST | `/auth/request-code` | pública | Envia código de 6 dígitos (cadastro + login) |
| POST | `/auth/verify-code` | pública | Valida código e cria sessão |
| GET | `/auth/me` | opcional | Retorna usuário da sessão ou `null` |
| POST | `/auth/logout` | sessão + CSRF | Encerra a sessão |

### POST /auth/request-code

```json
{ "email": "voce@exemplo.com" }
```

Resposta `200` (genérica, evita enumeração de contas):

```json
{ "message": "Se o e-mail estiver correto, enviaremos um código de acesso para ele." }
```

Limites: 10 solicitações/15 min por IP + cooldown de 60 s por e-mail.

### POST /auth/verify-code

```json
{ "email": "voce@exemplo.com", "code": "123456" }
```

Resposta `200`:

```json
{
  "user": {
    "id": "uuid",
    "email": "voce@exemplo.com",
    "name": null,
    "role": "USER",
    "createdAt": "2026-01-01T00:00:00.000Z"
  }
}
```

Define os cookies de sessão e CSRF.

## Usuários

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| PATCH | `/users/me` | sessão + CSRF | Atualiza o nome de exibição |

```json
{ "name": "Seu Nome" }
```

`role` não é aceito — o schema é estrito.

## Administração

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/admin/users` | SUPER_ADMIN | Lista usuários com contagem de projetos |

Somente o e-mail definido em `SUPER_ADMIN_EMAIL` pode acessar. Não existe rota
para alterar papéis.

## Projetos

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/projects` | sessão | Lista projetos do usuário autenticado |
| POST | `/projects` | sessão + CSRF | Cria projeto |
| GET | `/projects/:id` | sessão | Detalhe (404 se não for do usuário) |
| PATCH | `/projects/:id` | sessão + CSRF | Atualiza nome/descrição |
| DELETE | `/projects/:id` | sessão + CSRF | Exclui (204) |

```json
{ "name": "Meu projeto", "description": "Opcional" }
```

Regras: nome de 1–80 caracteres; descrição até 500; isolamento por `user_id` em
todas as queries.

## Arquivos do projeto

Workspace virtual em SQLite. Todas as rotas exigem sessão e CSRF nas escritas.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/projects/:id/files` | Lista arquivos (caminho, bytes, atualização) |
| POST | `/projects/:id/files` | Cria `{ path, content? }` |
| GET | `/projects/:id/files/:fileId` | Conteúdo + hash |
| PATCH | `/projects/:id/files/:fileId` | Atualiza `{ content }` |
| DELETE | `/projects/:id/files/:fileId` | Exclui (204) |
| GET | `/projects/:id/files/revisions` | Revisões recentes do projeto |
| GET | `/projects/:id/files/:fileId/revisions` | Revisões do arquivo |

Regras: caminho relativo, ≤ 200 caracteres, sem `..`/absoluto/nome reservado do
Windows; arquivos ≤ 200 KB; projeto ≤ 2 MB. Caminhos de segredos (`.env`,
`.git`, `node_modules`, `.ssh`, chaves, bancos, logs) são recusados. Toda escrita
gera revisão com hash.

## Xpandz AI

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/ai/status` | sessão | Provedor, emergência, permissões, limites e uso |
| GET | `/ai/conversations` | sessão | Lista conversas; `?projectId=` opcional |
| POST | `/ai/conversations` | sessão + CSRF | Cria `{ title?, projectId? }` |
| GET | `/ai/conversations/:id` | sessão | Conversa + mensagens |
| PATCH | `/ai/conversations/:id` | sessão + CSRF | Renomeia `{ title }` |
| DELETE | `/ai/conversations/:id` | sessão + CSRF | Exclui (204) |
| POST | `/ai/conversations/:id/messages` | sessão + CSRF + rate limit | Envia mensagem |
| GET | `/ai/proposals` | sessão | Lista propostas; `?projectId=&status=&limit=` |
| GET | `/ai/proposals/:id` | sessão | Detalhe com operações e hash |
| POST | `/ai/proposals/:id/approve` | sessão + CSRF + rate limit | Aprova e aplica |
| POST | `/ai/proposals/:id/reject` | sessão + CSRF + rate limit | Rejeita |

### POST /ai/conversations/:id/messages

```json
{
  "content": "Crie um README.md com a descrição do projeto.",
  "projectId": "uuid-opcional",
  "selectedFileIds": ["uuid-opcional"]
}
```

Resposta `201`:

```json
{
  "conversation": { "id": "…", "messageCount": 2 },
  "userMessage": { "role": "user", "content": "…" },
  "assistantMessage": {
    "role": "assistant",
    "content": "…",
    "provider": "mock",
    "model": "mock-local",
    "inputTokens": 407,
    "outputTokens": 176
  },
  "proposal": {
    "id": "…",
    "summary": "Criar README.md",
    "operationsHash": "64 hex",
    "approvalPhrase": "APROVAR-XXXXXXXX",
    "requiresStrongApproval": false,
    "status": "pending",
    "expiresAt": "…"
  },
  "context": { "files": [], "suspiciousCount": 0, "estimatedTokens": 0 },
  "usage": { "totalTokens": 583, "estimated": true },
  "memory": { "trimmed": false, "estimatedTokens": 0 },
  "warnings": []
}
```

`proposal` é `null` quando a resposta não sugere arquivos. Proposta inválida é
descartada e gera item em `warnings`.

### POST /ai/proposals/:id/approve

```json
{
  "operationsHash": "64 hex da proposta",
  "confirmation": "APROVAR-XXXXXXXX"
}
```

`confirmation` é obrigatória quando `requiresStrongApproval = true` (exclusões,
`package.json`, lockfiles, Docker, `.github`). Resposta:

```json
{
  "proposal": { "status": "applied" },
  "filesChanged": ["README.md"],
  "tests": {
    "status": "not_run",
    "reason": "Não há sandbox de execução nesta etapa."
  }
}
```

`409` é retornado para proposta expirada, já decidida ou arquivo alterado desde
a criação (`PROPOSAL_STALE`). `403` para hash/frase incorretos ou proposta de
outro usuário.

## Administração da IA

Somente `SUPER_ADMIN`.

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/ai/status` | Status + configuração do provedor (sem chave) |
| POST | `/admin/ai/stop` | Para `{ reason }` (3–300 caracteres) |
| POST | `/admin/ai/resume` | Retoma |
| GET | `/admin/ai/operations` | Operações; `?status=&limit=` |
| GET | `/admin/ai/audit` | Auditoria; `?limit=&offset=` |

O status nunca devolve `AI_OPENAI_API_KEY`; apenas `hasApiKey: true|false`.

## Saúde

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/health` | pública | Status da API |

## Códigos de erro relevantes

| HTTP | Código | Situação |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Dados inválidos |
| 400 | `INVALID_CODE` | Código inválido/expirado/usado |
| 401 | `UNAUTHENTICATED` | Sessão ausente ou expirada |
| 403 | `CSRF_INVALID` | Header CSRF ausente/divergente |
| 403 | `ORIGIN_NOT_ALLOWED` | `Origin` não permitido |
| 403 | `FORBIDDEN` | Sem permissão (ex.: admin) |
| 404 | `PROJECT_NOT_FOUND` | Projeto inexistente ou de outro usuário |
| 404 | `CONVERSATION_NOT_FOUND` | Conversa inexistente ou de outro usuário |
| 404 | `PROPOSAL_NOT_FOUND` | Proposta inexistente ou de outro usuário |
| 404 | `FILE_NOT_FOUND` | Arquivo inexistente |
| 400 | `INVALID_PATH` | Caminho inválido, absoluto ou com `..` |
| 403 | `SENSITIVE_PATH` | `.env`, chaves, bancos, `.git`, `node_modules` |
| 409 | `PROPOSAL_STALE` | Arquivo mudou depois da proposta |
| 409 | `PROPOSAL_EXPIRED` | Proposta expirou |
| 429 | `TOKEN_DAILY_LIMIT` | Limite diário de tokens atingido |
| 429 | `TOKEN_CONVERSATION_LIMIT` | Limite de tokens da conversa atingido |
| 503 | `AI_STOPPED` | Parada de emergência ativa |
| 502 | `AI_PROVIDER_ERROR` | Falha do provedor |
| 504 | `AI_TIMEOUT` | Provedor excedeu o timeout |
| 429 | `RATE_LIMITED` | Limite de requisições |
| 429 | `CODE_COOLDOWN` | Reenvio antes do cooldown |
| 502 | `EMAIL_DELIVERY_FAILED` | Falha no envio do código |
