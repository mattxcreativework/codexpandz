# Trilha de aprendizado — CodeXpandz

Este guia existe para você **acompanhar e entender** o desenvolvimento do
CodeXpandz, não só usar o resultado. A ideia é que cada camada do projeto possa
ser lida, testada e explicada por você — inclusive em entrevistas.

---

## 1. Onde acompanhar o processo

| Fonte | O que mostra | Como abrir |
|---|---|---|
| `PROJECT_STATUS.md` | Fonte da verdade: o que está pronto, o que falta, problemas | VS Code |
| `git log --oneline` | Cada commit como uma entrega pequena | Terminal |
| Aba **Source Control** do VS Code | Diff exato de cada mudança | VS Code |
| `npm run dev` | API + interface rodando; logs da autenticação | Terminal |
| Navegador → DevTools | Cookies, headers, requisições reais (Network) | F12 |
| `ARCHITECTURE.md` | Visão macro, fluxos e decisões | VS Code |
| `SECURITY.md` | O que está protegido e o que ainda é risco | VS Code |
| `docs/DECISIONS.md` | Por que cada escolha foi feita (ADRs) | VS Code |
| `server/tests/*` | Especificação executável do comportamento | `npm test` |

> Regra de ouro: **documentação desatualizada é bug**. Se você mudar o código,
> atualize `PROJECT_STATUS.md` e os docs relacionados.

---

## 2. Ordem de leitura do código (do macro ao micro)

### Backend

1. `server/src/app.ts` — monta o Express, middlewares e rotas.
2. `server/src/index.ts` — carrega `.env`, abre o banco e sobe o servidor.
3. `server/src/config/env.ts` — configuração tipada e validada (falha rápido).
4. `server/src/db/schema.ts` → `database.ts` — modelo de dados e acesso SQL.
5. `server/src/middleware/auth.ts` — sessão por cookie e permissões.
6. `server/src/middleware/csrf.ts` → `origin.ts` → `rate-limit.ts`.
7. `server/src/modules/auth/service.ts` — código de acesso, HMAC e sessão.
8. `server/src/modules/projects/service.ts` — CRUD com isolamento por dono.
9. `server/src/modules/*/routes.ts` — validação + respostas HTTP.

### Frontend

1. `client/src/main.tsx` — providers globais (tema, toast, auth, projetos).
2. `client/src/App.tsx` — rotas.
3. `client/src/lib/api.ts` — cliente HTTP com CSRF e erros tipados.
4. `client/src/context/AuthContext.tsx` — estado de autenticação.
5. `client/src/components/AppShell.tsx` — layout protegido.
6. `client/src/pages/LoginPage.tsx` — fluxo passwordless em duas etapas.
7. `client/src/styles/*` — design tokens, componentes e páginas.

---

## 3. Conceitos usados (e onde estão no código)

### Login sem senha (OTP)

1. Usuário informa o e-mail → `POST /api/auth/request-code`.
2. Backend gera um código de 6 dígitos, guarda apenas o **hash HMAC** e envia.
3. Usuário digita o código → `POST /api/auth/verify-code`.
4. Backend compara com tempo constante e cria uma sessão opaca.

Onde ver: `modules/auth/service.ts`, `lib/crypto.ts`, `lib/mailer.ts`.

### Sessão segura

- Token aleatório de 32 bytes vai no cookie `cx_session` (**httpOnly**).
- O banco guarda apenas `sha256(token)` → vazamento do banco não gera sessões.
- Cookie `SameSite=Lax`, `Secure` em produção, expiração de 7 dias.

Onde ver: `middleware/auth.ts`, `modules/auth/service.ts`.

### CSRF

- Padrão **double-submit cookie**: cookie `cx_csrf` (legível pelo JS) +
  header `X-CSRF-Token` em toda escrita.
- Ainda há checagem de `Origin` e `SameSite=Lax` como camadas extras.

Onde ver: `middleware/csrf.ts`, `middleware/origin.ts`, `client/src/lib/api.ts`.

### Validação e SQL

- Toda entrada passa por **Zod** no backend (`middleware/validate.ts`).
- Queries usam **prepared statements** (`?`) — sem concatenar SQL.
- Projetos são sempre filtrados por `user_id` (proteção contra IDOR).

Onde ver: `modules/projects/*`, `db/database.ts`.

### Permissões no servidor

- `SUPER_ADMIN` é derivado **somente** do e-mail configurado no `.env`.
- Não existe rota para promover usuários.
- `PATCH /users/me` aceita apenas `{ name }` (schema `.strict()`).

Onde ver: `modules/users/service.ts`, `modules/admin/routes.ts`.

---

## 4. Como ver funcionando (passo a passo)

```bash
# na raiz do repositório
npm install
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# cole o valor em SESSION_SECRET e ajuste SUPER_ADMIN_EMAIL
npm run dev
```

- Interface: http://localhost:5173
- API: http://localhost:4000/api/health
- O código de acesso aparece no **terminal** (modo desenvolvimento).

### Ver o que acontece por baixo

1. Abra o DevTools → **Network** e faça login.
2. Inspecione `request-code` e `verify-code`.
3. Em **Application → Cookies**, veja `cx_session` (HttpOnly) e `cx_csrf`.
4. Tente uma requisição de escrita sem o header CSRF (`curl`/console) → 403.
5. Faça logout e note que o cookie de sessão é limpo.

---

## 5. Exercícios sugeridos

1. **Expiração**: reduza `LOGIN_CODE_TTL_MINUTES` para 1 e tente usar um código
   após 2 minutos. O que muda na resposta?
2. **Teste novo**: escreva um teste que prove que o código só funciona uma vez.
3. **Feature pequena**: adicione um campo `status` ao projeto (schema, API, UI).
4. **Observabilidade**: adicione um log estruturado em `project.updated` e veja
   no terminal.
5. **Segurança**: tente acessar o projeto de outro usuário pela URL e explique
   por que o retorno é 404 (e não 403).

---

## 6. Como este projeto é construído

Fluxo usado em cada etapa:

1. **Ler o estado atual** (`PROJECT_STATUS.md`, código, docs).
2. **Planejar** a menor mudança coerente com a arquitetura.
3. **Implementar** backend → frontend → testes.
4. **Validar**: `npm run typecheck`, `npm test`, `npm run build`.
5. **Documentar** decisões e atualizar o status.
6. **Commitar** em unidades pequenas e legíveis.

Comandos úteis:

| Comando | Para quê |
|---|---|
| `npm run dev` | API + interface em modo desenvolvimento |
| `npm test` | Testes de API (Vitest + Supertest) |
| `npm run typecheck` | TypeScript em server e client |
| `npm run build` | Build de produção |
| `npm run start` | API servindo o build (após build) |

---

## 7. Próximo passo de estudo

Com os Passos 1 e 2 entregues, a evolução natural é:

- Estudar **sandbox de execução** (processo, filesystem efêmero, limites de
  recurso, rede bloqueada) antes de qualquer execução de código.
- Implementar **streaming** de tokens com cancelamento e os mesmos orçamentos.
- Estudar autorização por recurso (RBAC/ABAC) antes de times/colaboração.
- Política de retenção para conversas e auditoria.
- Store compartilhado (Redis) para rate limit e emergência em múltiplos hosts.
- Deploy com HTTPS, SMTP real e backup do banco.

Leituras recomendadas no código: `server/src/ai/engine.ts` (orquestração),
`server/src/ai/proposals.ts` (hash/aprovação), `server/src/ai/context.ts`
(Smart Context) e `server/src/ai/policy.ts` (autoridade estática).
