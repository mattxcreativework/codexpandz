# CodeXpandz — Architecture

Documento técnico do Passo 1. Explica **como** o sistema é montado, por que as
fronteiras existem e onde o motor de IA vai encaixar.

---

## 1. Visão geral

```
┌──────────────────────────────┐
│  Browser (SPA React 19)      │
│  Vite · React Router · CSS   │
└──────────────┬───────────────┘
               │ HTTP/JSON + cookies
               │ (dev: proxy Vite → :4000)
┌──────────────▼───────────────┐
│  Express 5 API               │
│  middleware → módulos        │
│  Zod · Helmet · rate limit   │
└──────┬───────────────┬───────┘
       │               │
┌──────▼──────┐  ┌─────▼──────────────┐
│  SQLite     │  │  Mailer (interface) │
│  node:sqlite│  │  ConsoleMailer      │
└─────────────┘  └────────────────────┘
```

Três princípios guiam a estrutura:

1. **Fronteira clara entre UI e API.** O frontend nunca decide autorização; ele
   reflete o que o servidor responde.
2. **Camadas nomeadas por responsabilidade.** Rotas cuidam de HTTP, services
   cuidam de regra de negócio, `db/` cuida de SQL.
3. **Trocas previsíveis.** SQLite → PostgreSQL, console → e-mail real, memória →
   Redis são substituições localizadas, não reescritas.

## 2. Estrutura de pastas

```
server/src/
├─ config/env.ts          # schema Zod do ambiente → AppConfig imutável
├─ db/
│  ├─ schema.ts           # DDL única (user_version = 1)
│  └─ database.ts         # abertura, helpers execute/getRow/all, transação
├─ lib/
│  ├─ crypto.ts           # HMAC, sha256, tokens, comparação constante
│  ├─ mailer.ts           # interface Mailer + ConsoleMailer
│  ├─ errors.ts           # AppError (status + código estável)
│  ├─ audit.ts            # eventos de auditoria
│  └─ logger.ts           # log estruturado JSON
├─ middleware/
│  ├─ request-id.ts       # x-request-id para correlação
│  ├─ auth.ts             # resolveSession, requireAuth, requireSuperAdmin
│  ├─ csrf.ts             # double-submit
│  ├─ origin.ts           # valida Origin em métodos de escrita
│  ├─ rate-limit.ts       # limitadores global/login/verify
│  ├─ validate.ts         # Zod para body/params
│  └─ error-handler.ts    # resposta uniforme, sem stack trace
└─ modules/
   ├─ auth/               # request-code, verify-code, me, logout
   ├─ users/              # perfil + regras de SUPER_ADMIN
   ├─ projects/           # CRUD isolado por dono
   └─ admin/              # leitura de usuários (SUPER_ADMIN)
```

```
client/src/
├─ components/   AppShell, Sidebar, Topbar, ProfileMenu, modais, cards
├─ context/      AuthContext, ProjectsContext, ThemeContext, ToastContext
├─ lib/          api.ts (fetch + CSRF + ApiError), format.ts
├─ pages/        Login, Home, Projects, Project, Settings, NotFound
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

## 5. Modelo de dados

```
users ──1:N── sessions
  │
  └────1:N── projects

login_codes   (independente; chave lógica = email)
audit_events  (independente; user_id/email opcionais)
```

- `users.role` tem `CHECK (role IN ('USER','SUPER_ADMIN'))`.
- `projects` tem FK com `ON DELETE CASCADE` e índice `(user_id, updated_at DESC)`
  para listagem ordenada.
- Timestamps em ISO-8601 UTC (`strftime('%Y-%m-%dT%H:%M:%fZ','now')`), o que
  mantém ordenação lexicográfica correta.
- `PRAGMA user_version = 1` marca a versão do schema; migrações numeradas são
  pré-requisito antes de alterar tabelas existentes.

## 6. Contratos e erros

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
  quando campos extras devem ser rejeitados (ex.: `role` em `/users/me`).

## 7. Frontend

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

## 8. Onde o Passo 2 encaixa

A arquitetura reserva pontos de extensão explícitos:

| Necessidade do Passo 2 | Ponto de extensão já existente |
|---|---|
| Chat/streaming | `pages/HomePage.tsx` (área do copiloto) + futura rota `/api/ai` |
| Execução longa | services isolados; introduzir fila (ex.: worker) sem tocar em rotas |
| Contexto por projeto | `projects.id` já é a fronteira natural de escopo |
| Custos de token | `audit_events` + novo domínio `usage` |
| Novo provedor de e-mail | implementar `Mailer` e injetar em `index.ts` |
| Múltiplas instâncias | trocar rate limit em memória por store compartilhado |
| PostgreSQL | substituir `db/database.ts` e migrar DDL versionada |

## 9. Limitações conscientes do Passo 1

- **Instância única.** Rate limit e sessões vivem no processo/SQLite.
- **Sem migrações.** Schema único; alterações exigem versionamento.
- **Sem e-mail real.** `ConsoleMailer` + bloqueio de boot em produção.
- **Sem deploy.** Falta escolher hospedagem e provedor de e-mail gratuitos.
- **Sem RBAC além de USER/SUPER_ADMIN.** Colaboração exigirá autorização por
  recurso, não apenas por papel.

Essas limitações estão registradas como pendências em `PROJECT_STATUS.md` e
como decisões em `docs/DECISIONS.md`.
