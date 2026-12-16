# CodeXpandz — Architecture

Documento técnico do sistema. Explica **como** o CodeXpandz é montado, por que as
fronteiras existem e onde o motor de IA encaixa. O detalhe do motor está em
[`AI_ARCHITECTURE.md`](./AI_ARCHITECTURE.md).

---

## 1. Visão geral

```
┌──────────────────────────────────────────────────────────────┐
│  Browser (SPA React 19)                                      │
│  Vite · React Router · CSS tokens                            │
│  Login · Home · Projetos · Chat · Workspace · Configurações  │
└──────────────┬───────────────────────────────────────────────┘
               │ HTTP/JSON + cookies
               │ (dev: proxy Vite → :4000)
┌──────────────▼───────────────────────────────────────────────┐
│  Express 5 API                                                │
│  middleware → módulos → motor de IA                           │
│  Zod · Helmet · rate limit · CSRF · audit                     │
└──────┬───────────────┬───────────────────────┬───────────────┘
       │               │                       │
┌──────▼──────┐  ┌─────▼──────────────┐  ┌─────▼──────────────┐
│  SQLite     │  │  Mailer (interface) │  │  AI provider       │
│  node:sqlite│  │  console · SMTP     │  │  mock · ollama ·   │
│  migrações  │  │                     │  │  openai-compatible │
└─────────────┘  └─────────────────────┘  └────────────────────┘
```

Três princípios guiam a estrutura:

1. **Fronteira clara entre UI e API.** O frontend nunca decide autorização; ele
   reflete o que o servidor responde.
2. **Camadas nomeadas por responsabilidade.** Rotas cuidam de HTTP, services
   cuidam de regra de negócio, `db/` cuida de SQL.
3. **Trocas previsíveis.** SQLite → PostgreSQL, console → e-mail real, SQLite
   rate-limit → Redis são substituições localizadas, não reescritas.

## 2. Estrutura de pastas

```
server/src/
├─ config/env.ts          # schema Zod do ambiente → AppConfig imutável
├─ db/
│  ├─ database.ts         # abertura, helpers, transação, backup
│  ├─ migrator.ts         # runner versionado + checksum SHA-256
│  └─ migrations/         # 001 baseline, 002 AI core
├─ lib/
│  ├─ crypto.ts           # HMAC, sha256, tokens, comparação constante
│  ├─ mailer.ts           # interface Mailer + ConsoleMailer + SMTP
│  ├─ errors.ts           # AppError (status + código estável)
│  ├─ audit.ts            # eventos de auditoria
│  ├─ rate-limit-store.ts # store SQLite para múltiplos processos
│  └─ logger.ts           # log estruturado JSON
├─ middleware/
│  ├─ request-id.ts       # x-request-id para correlação
│  ├─ auth.ts             # resolveSession, requireAuth, requireSuperAdmin
│  ├─ csrf.ts             # double-submit
│  ├─ origin.ts           # valida Origin em métodos de escrita
│  ├─ rate-limit.ts       # limitadores global/login/verify/ai/proposal
│  ├─ validate.ts         # Zod para body/params
│  └─ error-handler.ts    # resposta uniforme, sem stack trace
├─ modules/
│  ├─ auth/               # request-code, verify-code, me, logout
│  ├─ users/              # perfil + regras de SUPER_ADMIN
│  ├─ projects/           # CRUD isolado por dono
│  └─ admin/              # leitura de usuários (SUPER_ADMIN)
└─ ai/
   ├─ engine.ts           # orquestrador, abort, redaction de saída
   ├─ providers/          # mock, ollama, openai-compatible
   ├─ context.ts          # Smart Context
   ├─ memory.ts           # histórico com orçamento
   ├─ proposals.ts        # validação/hash/aprovação/aplicação
   ├─ files.ts            # workspace virtual + revisões
   ├─ policy.ts           # matriz de autoridade
   ├─ security.ts         # injection, redaction, sanitização
   ├─ usage.ts            # tokens, custo, orçamento
   ├─ audit.ts            # eventos e operações append-only
   ├─ settings.ts         # parada de emergência
   ├─ tools.ts            # ferramentas somente-leitura
   └─ *-routes.ts         # usuário, arquivos, admin
```

```
client/src/
├─ components/   AppShell, Sidebar, ChatPanel, ProposalReview,
│                FileWorkspace, ProposalsPanel, AdminAiPanel, modais
├─ context/      AuthContext, ProjectsContext, ThemeContext, ToastContext
├─ lib/          api.ts (fetch + CSRF + ApiError), diff.ts, format.ts
├─ pages/        Login, Home, Projects, Project, Chat, Settings, NotFound
├─ styles/       base (tokens/temas), components, layout, pages
└─ types/        contratos espelhando a API
```

## 3. Fluxo de autenticação

```
Usuário                SPA                     API                     Banco
  │  e-mail             │                       │                        │
  ├────────────────────►│ POST /auth/request-code│                        │
  │                     ├──────────────────────►│ cooldown?              │
  │                     │                       ├───────────────────────►│
  │                     │                       │ upsert user            │
  │                     │                       │ código = random(6)     │
  │                     │                       │ hash HMAC → login_codes│
  │                     │                       │ mailer.sendLoginCode() │
  │                     │◄──────────────────────┤ 200 genérico           │
  │  código             │                       │                        │
  ├────────────────────►│ POST /auth/verify-code│                        │
  │                     ├──────────────────────►│ busca código ativo     │
  │                     │                       │ expirado? tentativas?  │
  │                     │                       │ compara em tempo const.│
  │                     │                       │ consome código         │
  │                     │                       │ cria sessão (hash)     │
  │                     │◄──────────────────────┤ Set-Cookie cx_session  │
  │                     │                       │ Set-Cookie cx_csrf     │
```

Decisões relevantes:

- **Cadastro = login.** O usuário é criado no primeiro `request-code`, evitando
  um fluxo separado e enumeração de contas.
- **Resposta genérica** em `request-code`: não revela se o e-mail existe.
- **Código anterior é consumido** ao emitir um novo (apenas o mais recente vale).
- **Cooldown** é por e-mail (60 s) e há rate limit por IP (10/15 min).
- **Tentativas** são contadas antes da comparação e o código morre na 6ª.

## 4. Sessão e CSRF

| Item | Implementação |
|---|---|
| Token | 32 bytes aleatórios (`base64url`) |
| Persistência | `sessions.token_hash = sha256(token)` |
| Cookie | `cx_session`, `HttpOnly`, `SameSite=Lax`, `Secure` em produção, 7 dias |
| Expiração | `expires_at` checado em cada requisição |
| Logout | `DELETE FROM sessions` + cookie expirado |
| CSRF | cookie `cx_csrf` legível + header `X-CSRF-Token` em métodos não seguros |
| Origin | `APP_ORIGIN` obrigatório em POST/PATCH/DELETE |

O middleware `resolveSession` roda por requisição nas rotas protegidas e atualiza
`last_used_at`. Sessões expiradas são removidas no boot (`cleanupExpiredRecords`)
e deixam de ser aceitas imediatamente pela checagem de data.

## 5. Migrações

- Arquivos numerados em `db/migrations/`, aplicados em ordem.
- Histórico em `schema_migrations` com nome e checksum SHA-256; um arquivo
  alterado depois de aplicado falha no boot em vez de reaplicar silenciosamente.
- `001` é o baseline do Passo 1 e é aceito em bancos que já tinham
  `user_version = 1` (não recria tabelas).
- `002` adiciona o núcleo de IA e triggers de auditoria append-only.
- Antes de uma migração destrutiva, o runner cria backup com `VACUUM INTO`.
- `PRAGMA foreign_keys = ON` e transação por migração.

## 6. Modelo de dados

```
users ──1:N── sessions
  │
  └────1:N── projects ──1:N── project_files ──1:N── project_file_revisions
                  │
                  └────1:N── ai_conversations ──1:N── ai_messages

ai_proposals      (usuário + projeto + conversa)
ai_usage          (tokens por requisição)
ai_operations     (chamadas em andamento/histórico)
ai_audit_events   (append-only)
app_settings      (estado da IA, incluindo parada de emergência)
schema_migrations (histórico de migrações)
login_codes       (independente; chave lógica = email)
audit_events      (independente; user_id/email opcionais)
```

- `users.role` tem `CHECK (role IN ('USER','SUPER_ADMIN'))`.
- `projects` tem FK com `ON DELETE CASCADE` e índice `(user_id, updated_at DESC)`.
- Conversas e propostas guardam `project_id`/`user_id` e são sempre filtradas por
  dono; apagar um projeto remove conversas, arquivos e propostas em cascata.
- `ai_audit_events` tem triggers que rejeitam `UPDATE` e `DELETE`.
- Timestamps em ISO-8601 UTC (`strftime('%Y-%m-%dT%H:%M:%fZ','now')`), o que
  mantém ordenação lexicográfica correta.

## 7. Contratos e erros

Toda resposta de erro segue o mesmo envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [{ "field": "name", "message": "Informe um nome para o projeto." }],
    "requestId": "…"
  }
}
```

- `code` é estável e consumível pelo cliente; `message` é para humanos.
- Erros inesperados viram `500 INTERNAL_ERROR` sem stack trace; o detalhe fica no
  log correlacionado pelo `requestId`.
- Validação: `validateBody`/`validateParams` com Zod; schemas usam `.strict()`
  quando campos extras devem ser rejeitados (ex.: `role` em `/users/me` e campos
  desconhecidos em propostas de IA).

## 8. Frontend

**Providers** (ordem importa):

```
BrowserRouter → ThemeProvider → ToastProvider → AuthProvider → ProjectsProvider → App
```

- `AuthProvider` faz bootstrap via `GET /auth/me`, expõe `status`, `user`,
  `requestCode`, `verifyCode`, `logout` e `updateProfile`.
- `ProjectsProvider` só carrega projetos quando há usuário autenticado; mantém a
  lista ordenada por `updatedAt`.
- `api.ts` centraliza `fetch`, envia `X-CSRF-Token` lido do cookie `cx_csrf`,
  converte falhas em `ApiError` e trata `401` derrubando a sessão local.
- `AppShell` protege rotas: sem sessão → `/login` (guardando `from`); com sessão
  em `/login` → `/`.
- Tema aplicado via `data-theme` no `<html>`, persistido em `localStorage`;
  escuro é o padrão.

**Design system:** tokens em `styles/base.css` (cores, raios, sombras, gradiente
de marca), componentes reutilizáveis em `components.css`, layout responsivo em
`layout.css` (sidebar vira off-canvas abaixo de 900 px) e composição de páginas
em `pages.css`.

**Superfícies do Passo 2:**

- `/chat` — histórico de conversas + painel de chat geral.
- `/projects/:id` — workspace com abas **Xpandz AI**, **Arquivos** e **Propostas**.
- `/settings` — painel do proprietário com status da IA, parada de emergência,
  operações e auditoria.

## 9. Camadas de IA

O motor é isolado em `server/src/ai/` e integrado via `AppDependencies.ai`, o que
permite injetar um provedor falso nos testes sem tocar em rede.

```
rota → Zod/CSRF/auth → AiEngine
                         ├─ policy (papel)
                         ├─ settings (emergência)
                         ├─ context (arquivos do projeto)
                         ├─ memory (histórico)
                         ├─ usage (orçamento)
                         ├─ provider (modelo)
                         └─ security → proposals → audit
```

Detalhes de fluxo, provedores, Smart Context, formato de proposta, hashes e
limites: [`AI_ARCHITECTURE.md`](./AI_ARCHITECTURE.md).
Modelo de ameaças e riscos residuais: [`AI_SAFETY.md`](./AI_SAFETY.md).

## 10. Limitações conscientes

- **Instância única.** Rate limit e parada de emergência são compartilhados entre
  processos no mesmo arquivo SQLite, não entre hosts distintos.
- **Sem execução de código.** Não há sandbox; a IA não roda comandos nem testes.
- **Sem streaming.** Resposta única por mensagem.
- **Sem e-mail real por padrão.** Console em dev; SMTP obrigatório em produção.
- **Sem deploy.** Falta escolher hospedagem e provedor de e-mail gratuitos.
- **Sem RBAC além de USER/SUPER_ADMIN.** Colaboração exigirá autorização por
  recurso, não apenas por papel.

Essas limitações estão registradas como pendências em `PROJECT_STATUS.md` e como
decisões em `docs/DECISIONS.md`.
