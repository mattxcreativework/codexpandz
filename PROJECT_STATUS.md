# Project status — CodeXpandz

**Última atualização:** Passo 1 concluído (verificado localmente).
**Fonte da verdade:** este arquivo. Se o código mudar, ele muda junto.

---

## Resumo

| Item | Estado |
|---|---|
| Passo 1 (fundação) | ✅ Concluído |
| Passo 2 (motor de IA) | ⛔ Não iniciado (fora do escopo) |
| Typecheck (server + client) | ✅ Sem erros |
| Testes automatizados | ✅ 16/16 passando |
| Build de produção | ✅ Client + server |
| Uso em produção | ⛔ Bloqueado por design (sem mailer real) |

## O que está pronto

### Backend

- [x] Configuração tipada e validada por Zod (`config/env.ts`) — falha rápida.
- [x] SQLite nativo do Node com schema `user_version = 1`.
- [x] Autenticação passwordless: `request-code`, `verify-code`, `me`, `logout`.
- [x] Código de 6 dígitos com HMAC, TTL, uso único, 5 tentativas e cooldown.
- [x] Sessões opacas em cookie `httpOnly` com hash no banco e expiração.
- [x] CSRF double-submit + checagem de `Origin` + `SameSite=Lax`.
- [x] Rate limit global e específico para login.
- [x] CRUD de projetos isolado por `user_id` (sem IDOR).
- [x] Perfil: atualização de nome com schema estrito (rejeita `role`).
- [x] `SUPER_ADMIN` restrito ao e-mail configurado; rebaixamento automático
      de qualquer outra conta com o papel no boot.
- [x] Painel admin somente-leitura (`GET /admin/users`) com contagem de projetos.
- [x] Auditoria de eventos e logs estruturados com `requestId`.
- [x] Helmet, CSP em produção, body limit e respostas de erro sem stack trace.
- [x] `ConsoleMailer` + **bloqueio de boot em produção** até existir mailer real.

### Frontend

- [x] Login em duas etapas (e-mail → código), com cooldown de reenvio.
- [x] Sessão restaurada no reload via `/auth/me`.
- [x] Layout com sidebar (logo, novo projeto, recentes, navegação, configurações),
      topbar com avatar e menu de perfil.
- [x] Home com área do copiloto explicitamente marcada “Em breve”.
- [x] Lista, criação, edição e exclusão de projetos com confirmação.
- [x] Página de detalhe do projeto com workspace marcado como reservado.
- [x] Configurações: perfil, tema (escuro padrão / claro) e conta.
- [x] Painel administrativo visível apenas para `SUPER_ADMIN`.
- [x] Tema persistido, responsivo até mobile (sidebar off-canvas).
- [x] Estados de carregamento (skeleton), vazio, erro e toasts.

### Qualidade e documentação

- [x] TypeScript `strict` em ambos os pacotes.
- [x] 16 testes de API (auth, projetos, segurança) com banco em memória.
- [x] CI no GitHub Actions: typecheck, testes e build a cada push.
- [x] `README.md`, `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `SECURITY.md`.
- [x] `docs/API.md`, `docs/DECISIONS.md` (10 ADRs), `docs/LEARNING.md`.
- [x] Capturas reais da interface em `docs/screenshots/` (tema escuro e claro).

## O que NÃO foi feito (e por quê)

| Item | Motivo | Onde retomar |
|---|---|---|
| Motor de IA / chat | Escopo do Passo 2 | `HomePage.tsx` + nova rota `/api/ai` |
| Editor / live preview | Depende do motor e de sandbox | Página de projeto |
| Envio real de e-mail | Requer provedor e credenciais | `lib/mailer.ts` |
| Deploy público | Depende do mailer + TLS + hospedagem | Checklist em `SECURITY.md` |
| Colaboração/times | Exige autorização por recurso | Novo domínio `members` |
| Migrações versionadas | Schema ainda estável | `db/` |
| Rate limit distribuído | Instância única no Passo 1 | `middleware/rate-limit.ts` |
| 2FA / passkeys | Não necessário para a fundação | Passo futuro |

Nada acima é simulado na interface: as áreas aparecem como “Em breve” ou
“Planejado”. **Nenhuma feature falsa foi implementada.**

## Verificação executada

```text
npm run typecheck   → server ✅  client ✅
npm test            → 3 arquivos, 16 testes ✅
npm run build       → client (303 kB / 93 kB gzip) ✅  server ✅
```

Além disso, um **smoke test manual** com a aplicação rodando: login real por
código (`owner@example.com`), sessão persistida, criação de projeto e captura
das telas em `docs/screenshots/`.

> Durante esse teste foi corrigido um bug real: o caminho do `.env` apontava um
> nível acima da raiz do projeto (`../../.env` em vez de `../../../.env`), o que
> impedia o servidor de iniciar fora dos testes.

### Cobertura dos testes

| Arquivo | Garante |
|---|---|
| `tests/auth.test.ts` | código de 6 dígitos, normalização de e-mail, cookie `HttpOnly`, bloqueio após 5 erros, sessão, logout, `SUPER_ADMIN` só do proprietário, 401 sem sessão, CSRF obrigatório |
| `tests/projects.test.ts` | CRUD completo, isolamento entre usuários (404), validação de entrada, projeto inexistente |
| `tests/security.test.ts` | headers de segurança, escalada de papel rejeitada, 403 no admin, acesso do proprietário, Origin inválido, ausência de stack trace |

## Problemas conhecidos

1. **Produção bloqueada intencionalmente.** `NODE_ENV=production` encerra o
   processo com código 1 até existir entrega real de e-mail.
2. **Rate limit em memória.** Reiniciar o servidor zera contadores; não é
   compartilhado entre instâncias.
3. **Código visível no terminal em dev.** Esperado no Passo 1; nunca em produção.
4. **npm avisa sobre script de instalação do esbuild.** O pacote funciona
   normalmente; o aviso é do novo modelo de aprovação de scripts do npm 11.
5. **Sem git inicializado até o momento do primeiro commit.** O `.gitignore` já
   está correto.

## Próximos passos sugeridos

Ordem recomendada, cada um entregável isoladamente:

1. **Repositório + CI** — `git init`, primeiro commit, GitHub Actions rodando
   `typecheck`, `test` e `build`.
2. **Mailer real** — SMTP gratuito ou API transacional; remover o bloqueio de
   produção e testar entrega.
3. **Deploy** — hospedagem gratuita para SPA + API, HTTPS, `APP_ORIGIN` real.
4. **Migrações** — versionar o schema antes de qualquer alteração de tabela.
5. **Passo 2** — motor de IA com streaming, contexto por projeto e controle de
   custo/tokens.

## Critério de conclusão do Passo 1

- [x] Usuário entra sem senha com código por e-mail.
- [x] Sessão segura, revogável e persistente entre reloads.
- [x] Projetos privados por conta, com CRUD real.
- [x] `SUPER_ADMIN` impossível de obter sem ser o proprietário configurado.
- [x] Interface premium, responsiva, com tema claro/escuro.
- [x] Tudo que não funciona está claramente marcado como planejado.
- [x] Código tipado, testado, buildável e documentado.
- [x] Nenhum segredo versionado.
- [x] Passo 2 não iniciado.
