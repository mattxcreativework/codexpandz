# CodeXpandz

**AI-assisted development where the model proposes, the server validates and you
approve every write.**

[![CI](https://github.com/mattxcreativework/codexpandz/actions/workflows/ci.yml/badge.svg)](https://github.com/mattxcreativework/codexpandz/actions/workflows/ci.yml)
![tests](https://img.shields.io/badge/tests-53%20passing-34d399?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0b1019)

**Open the app:** [http://localhost:5173](http://localhost:5173) — run
`npm install && npm run dev` first.
**Repository:** [github.com/mattxcreativework/codexpandz](https://github.com/mattxcreativework/codexpandz)
**Live demo:** not deployed yet — the checklist in [SECURITY.md](./SECURITY.md)
lists what production requires.

> **Status:** Steps 1 and 2 are complete and verified (typecheck, 53 tests,
> production build, real browser smoke test). Full status in
> [PROJECT_STATUS.md](./PROJECT_STATUS.md).

---

## What it is

A passwordless workspace where you chat with the Xpandz AI inside a project, it
reads a bounded context, and every change becomes a reviewable proposal instead
of a direct file write.

There is no fake AI and no fake execution: the `mock` provider says it is mock,
and because there is no sandbox, no command or test is ever executed.

## What works

| Area | Behavior |
|---|---|
| Auth | 6-digit email code, single use, 10 min TTL, 5 attempts, resend cooldown |
| Sessions | Opaque token in `HttpOnly` cookie, hashed server-side, instant logout |
| Projects | Create, list, edit, delete — isolated per user |
| Chat | General or project conversations, persisted history, visible provider/model |
| Smart Context | Relevant files, token budget, truncation, secret redaction, injection flags |
| Proposals | AI proposes `create/update/delete`; nothing is written before approval |
| Strong approval | Deletes, dependencies, Docker and `.github` require `APROVAR-XXXXXXXX` |
| Files | Virtual per-project workspace with hashed revisions and restore |
| Owner controls | Emergency stop (persisted + aborted calls), operations, append-only audit |
| Budgets | Daily, per-conversation, per-message and per-context token limits |
| UI | Dark/light theme, responsive layout, loading/empty/error states |

## Safety model

- The AI has **no write tool**: it emits a proposal block, nothing else.
- The AI **cannot approve** its own work: approval needs your session, CSRF, the
  exact operations hash and, when sensitive, a derived confirmation phrase.
- The AI **cannot escalate**: authority is a static server-side matrix, and
  proposal schemas reject unknown fields.
- The AI **does not see secrets**: `.env`, keys, databases and logs stay out of
  the workspace; secret patterns are redacted before and after the model.
- Prompt injection is treated as **data**: files are wrapped in
  `<untrusted_context>` with a random boundary and flagged when suspicious.
- Audit is **append-only**: SQLite triggers reject `UPDATE` and `DELETE`.

More: [AI_ARCHITECTURE.md](./AI_ARCHITECTURE.md) · [AI_SAFETY.md](./AI_SAFETY.md) · [SECURITY.md](./SECURITY.md)

## Screenshots

| Project chat | Proposal review |
|---|---|
| ![Project chat](./docs/screenshots/ai-chat.png) | ![Proposal review](./docs/screenshots/ai-proposal.png) |

| File workspace | Owner controls |
|---|---|
| ![Files](./docs/screenshots/ai-files.png) | ![AI admin](./docs/screenshots/ai-admin.png) |

| Home | Conversations |
|---|---|
| ![Home](./docs/screenshots/home.png) | ![Conversations](./docs/screenshots/ai-conversations.png) |

## Stack

React 19 + TypeScript + Vite · Express 5 + TypeScript · `node:sqlite` with
versioned migrations · Zod · Vitest + Supertest · custom CSS design system.
No ORM, no native module, no paid service required.

## Quick start

Needs **Node.js ≥ 24** (tested on 26.13).

```bash
npm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
# put the value in SESSION_SECRET and set SUPER_ADMIN_EMAIL

npm run dev
```

- App: <http://localhost:5173>
- API: <http://localhost:4000/api/health>

In development the login code is printed in the terminal. Production refuses to
boot without SMTP and with `AI_PROVIDER=mock`.

### AI providers

| Provider | Use case | Network | Production |
|---|---|---|---|
| `mock` | Dev, tests, honest demo | none | rejected at boot |
| `ollama` | Real local model, free | local | allowed |
| `openai-compatible` | Any `/chat/completions` server | configurable | allowed |

Real local model:

```bash
ollama pull llama3.2
# .env
AI_PROVIDER=ollama
AI_MODEL=llama3.2
```

Every variable — SMTP, AI keys, token budgets, rate limits — is documented in
[`.env.example`](./.env.example). API keys stay on the server.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | API + app with reload |
| `npm test` | 53 API tests (Vitest + Supertest) |
| `npm run typecheck` | Strict TypeScript, server and client |
| `npm run build` | Production build (client + server) |
| `npm start` | Serve the build (production guards apply) |

## Project layout

```
client/src/    components · context · lib · pages · styles
server/src/    ai · config · db · lib · middleware · modules
server/tests/  auth · projects · security · migrations · mailer · rate limit · ai
docs/          API · ADRs · learning path · screenshots
```

## Documentation

| Doc | Content |
|---|---|
| [PROJECT_STATUS.md](./PROJECT_STATUS.md) | Source of truth: done, pending, risks |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Layers, flows, data model |
| [SECURITY.md](./SECURITY.md) | Threat model and production checklist |
| [AI_ARCHITECTURE.md](./AI_ARCHITECTURE.md) | Engine, context, proposals, budgets |
| [AI_SAFETY.md](./AI_SAFETY.md) | AI threats, tests, residual risks |
| [docs/API.md](./docs/API.md) | HTTP contracts and error codes |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | ADRs |
| [docs/LEARNING.md](./docs/LEARNING.md) | Study path |

## Not built yet

Streaming, code execution/sandbox, real filesystem editing, teams/collaboration,
public deploy, multi-host rate limiting and data retention. Nothing above is
simulated in the UI.
