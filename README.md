# CodeXpandz

**A fundação de uma plataforma de desenvolvimento assistido por IA.**
Passo 1 — autenticação passwordless, contas, projetos e uma base segura para o
motor de IA que virá no Passo 2.

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0b1019" />
  <img alt="Express" src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" />
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?style=flat-square&logo=sqlite&logoColor=white" />
  <img alt="Vitest" src="https://img.shields.io/badge/tests-16%20passing-34d399?style=flat-square" />
  <img alt="CI" src="https://github.com/mattxcreativework/codexpandz/actions/workflows/ci.yml/badge.svg" />
  <img alt="Licença" src="https://img.shields.io/badge/license-MIT-8b5cf6?style=flat-square" />
</p>

> **Status:** Passo 1 concluído e verificado (typecheck, 16 testes, build de
> produção). O motor de IA **não** faz parte deste passo. Detalhes em
> [`PROJECT_STATUS.md`](./PROJECT_STATUS.md).

---

## Sumário

- [O que é](#o-que-é)
- [O que já funciona](#o-que-já-funciona)
- [O que ainda não existe](#o-que-ainda-não-existe)
- [Stack](#stack)
- [Como rodar](#como-rodar)
- [Scripts](#scripts)
- [Estrutura](#estrutura)
- [Segurança em 60 segundos](#segurança-em-60-segundos)
- [Testes](#testes)
- [Documentação](#documentação)
- [English overview](#english-overview)

---

## O que é

CodeXpandz é uma plataforma onde o usuário descreve o que quer construir e
recebe ajuda de um copiloto de IA dentro de um workspace por projeto.

Este repositório entrega o **Passo 1**: a fundação de produto — identidade,
acesso, dados e interface — construída para receber o motor de IA sem
reestruturação.

O princípio do projeto é **não fingir**: tudo que não está conectado aparece na
interface como “planejado”, e nada é simulado para parecer pronto.

## O que já funciona

| Área | Comportamento real |
|---|---|
| Login sem senha | Código de 6 dígitos por e-mail, uso único, TTL de 10 min, no máximo 5 tentativas, cooldown de reenvio |
| Sessão | Cookie `httpOnly` + token opaco com hash no banco, expiração de 7 dias, logout imediato no servidor |
| Conta | Criada automaticamente no primeiro acesso; nome de exibição editável |
| Projetos | Criar, listar, abrir, renomear, editar descrição e excluir — sempre isolados por usuário |
| Interface | Login em duas etapas, sidebar com projetos recentes, home, projetos, detalhe do projeto e configurações |
| Tema | Escuro por padrão + claro, persistido no navegador |
| Admin | Painel somente-leitura para o proprietário (`SUPER_ADMIN`), com contagem de projetos por usuário |
| Segurança | Helmet/CSP, rate limit, CSRF double-submit, checagem de Origin, validação Zod e auditoria |
| Docs | README, status, arquitetura, segurança, API, ADRs e trilha de estudo |

## Interface

Capturas reais da aplicação rodando localmente — sem mockups, sem telas
fabricadas.

| Entrada sem senha | Home com o copiloto reservado |
|---|---|
| ![Login por código de e-mail](./docs/screenshots/login.png) | ![Home do CodeXpandz](./docs/screenshots/home.png) |

| Projetos do usuário | Detalhe com workspace reservado |
|---|---|
| ![Lista de projetos](./docs/screenshots/projects.png) | ![Detalhe do projeto](./docs/screenshots/project.png) |

| Tema claro | Configurações e painel do proprietário |
|---|---|
| ![Home no tema claro](./docs/screenshots/home-light.png) | ![Configurações](./docs/screenshots/settings.png) |

## O que ainda não existe

Estas capacidades estão **planejadas**, sinalizadas na UI e fora do escopo do
Passo 1:

- Motor de IA, chat funcional, streaming e orçamento de tokens.
- Editor de código, live preview e execução de projetos.
- Colaboração, times e permissões por recurso.
- Envio de e-mail real — em desenvolvimento o código aparece no terminal e o
  servidor **se recusa a iniciar em produção** até um provedor existir.
- Deploy público, migrações versionadas e rate limit distribuído.

## Stack

**Frontend** React 19 + TypeScript + Vite, React Router, CSS próprio com design
tokens (sem framework de UI).
**Backend** Express 5 + TypeScript, Zod, Helmet, express-rate-limit,
cookie-parser.
**Dados** SQLite nativo do Node (`node:sqlite`) — sem ORM, sem dependência
nativa, sem serviço externo.
**Qualidade** Vitest + Supertest, TypeScript `strict`, build de produção.

Custo de infraestrutura: **zero**. Nenhum serviço pago é necessário para rodar.

## Como rodar

Pré-requisitos: **Node.js ≥ 24** (testado em 26.13) e npm.

```bash
# 1. instalar
npm install

# 2. configurar
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# cole o valor em SESSION_SECRET e defina SUPER_ADMIN_EMAIL no .env

# 3. subir API + interface
npm run dev
```

- Interface: <http://localhost:5173>
- API: <http://localhost:4000/api/health>

Em desenvolvimento o código de acesso é impresso no terminal:

```
────────────────────────────────────────────────────
  CodeXpandz — código de acesso (modo desenvolvimento)
  Para:    voce@exemplo.com
  Código:  482913
  Expira:  10 minutos
────────────────────────────────────────────────────
```

### Variáveis de ambiente

| Variável | Obrigatória | Padrão | Para quê |
|---|---|---|---|
| `SESSION_SECRET` | sim | — | HMAC dos códigos; mínimo 32 caracteres |
| `SUPER_ADMIN_EMAIL` | sim | — | Único e-mail que pode ser `SUPER_ADMIN` |
| `NODE_ENV` | não | `development` | `production` bloqueia o boot sem mailer real |
| `PORT` | não | `4000` | Porta da API |
| `APP_ORIGIN` | não | `http://localhost:5173` | Origem permitida na checagem de CSRF |
| `DATABASE_PATH` | não | `./data/codexpandz.db` | Banco SQLite (relativo a `server/`) |
| `SESSION_TTL_DAYS` | não | `7` | Duração da sessão |
| `LOGIN_CODE_TTL_MINUTES` | não | `10` | Validade do código |
| `LOGIN_CODE_RESEND_SECONDS` | não | `60` | Cooldown de reenvio |
| `TRUST_PROXY` | não | `false` | `true` apenas atrás de proxy confiável |
| `CLIENT_DIST_PATH` | não | `client/dist` | Build servido pelo Express |

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API + interface com reload |
| `npm test` | 16 testes de API (Vitest + Supertest) |
| `npm run typecheck` | TypeScript estrito em server e client |
| `npm run build` | Build de produção (client + server) |
| `npm start` | API servindo o build (bloqueado em produção sem mailer real) |

## Estrutura

```
codexpandz/
├─ client/                    # SPA React + Vite
│  └─ src/
│     ├─ components/          # AppShell, Sidebar, modais, cards
│     ├─ context/             # Auth, Projects, Theme, Toast
│     ├─ lib/                 # cliente HTTP com CSRF
│     ├─ pages/               # Login, Home, Projects, Project, Settings
│     └─ styles/              # tokens, componentes, layout, páginas
├─ server/
│  ├─ src/
│  │  ├─ config/              # env validado por Zod
│  │  ├─ db/                  # schema + acesso SQL
│  │  ├─ lib/                 # crypto, mailer, auditoria, erros, logger
│  │  ├─ middleware/          # auth, CSRF, Origin, rate limit, erros
│  │  └─ modules/             # auth, users, projects, admin
│  └─ tests/                  # auth, projects, security
├─ docs/                      # API, ADRs, trilha de estudo
├─ ARCHITECTURE.md
├─ SECURITY.md
└─ PROJECT_STATUS.md
```

## Segurança em 60 segundos

- **Sem senhas**: nada de hash de senha para vazar; o risco migra para o
  canal de e-mail (documentado como pendência).
- **Código de uso único**: armazenado como `HMAC-SHA256(secret, email:code)`,
  comparado em tempo constante, invalidado após uso, expiração ou 5 erros.
- **Sessão opaca**: o cookie carrega um token aleatório; o banco guarda só
  `sha256(token)`. Logout apaga a linha — revogação imediata.
- **CSRF**: double-submit cookie + header, `SameSite=Lax` e checagem de
  `Origin` como camadas independentes.
- **Autorização no servidor**: `SUPER_ADMIN` só vem de `SUPER_ADMIN_EMAIL`;
  não existe rota de promoção; `PATCH /users/me` rejeita `role` (schema estrito).
- **IDOR**: toda query de projeto filtra por `user_id`; projeto de terceiros
  responde `404`, não `403`, para não confirmar existência.

Detalhes, modelo de ameaças e pendências: [`SECURITY.md`](./SECURITY.md).

## Testes

```bash
npm test
```

```
Test Files  3 passed (3)
     Tests  16 passed (16)
```

Cobrem: fluxo completo de login, código errado e bloqueio por tentativas,
sessão/logout, `SUPER_ADMIN` restrito ao proprietário, CSRF obrigatório,
isolamento de projetos entre usuários, tentativa de escalada de papel, painel
admin, headers de segurança e ausência de stack trace nas respostas.

## Documentação

| Documento | Conteúdo |
|---|---|
| [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) | Fonte da verdade: pronto, pendente, riscos |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Camadas, fluxos, modelo de dados, decisões |
| [`SECURITY.md`](./SECURITY.md) | Modelo de ameaças, controles, pendências |
| [`docs/API.md`](./docs/API.md) | Contratos HTTP, erros e cookies |
| [`docs/DECISIONS.md`](./docs/DECISIONS.md) | ADRs (10 decisões registradas) |
| [`docs/LEARNING.md`](./docs/LEARNING.md) | Trilha de estudo e exercícios |

## English overview

CodeXpandz is an AI-assisted development platform. **Step 1** delivers the
product foundation: passwordless email-code authentication, hashed server-side
sessions, per-user project CRUD, a premium dark/light interface, and a
security-first Express API — all with zero paid infrastructure.

The AI engine is intentionally **not** part of this step: no fake responses, no
simulated features. Everything not yet wired is labeled as planned.

Run it with `npm install && npm run dev` (Node ≥ 24, `.env` from
`.env.example`). Tests: `npm test`. Architecture and threat model are documented
in `ARCHITECTURE.md` and `SECURITY.md`.

## Licença

MIT — veja [`LICENSE`](./LICENSE).
