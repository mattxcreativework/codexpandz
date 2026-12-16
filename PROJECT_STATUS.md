# Project status — CodeXpandz

**Última atualização:** Passo 2 concluído (verificado localmente e no navegador).
**Fonte da verdade:** este arquivo. Se o código mudar, ele muda junto.

---

## Resumo

| Item | Estado |
|---|---|
| Passo 1 (fundação) | ✅ Concluído |
| Passo 2 (motor de IA) | ✅ Concluído |
| Passo 3 | ⛔ Não iniciado (fora do escopo) |
| Typecheck (server + client) | ✅ Sem erros |
| Testes automatizados | ✅ 53/53 passando (7 arquivos) |
| Build de produção | ✅ Client + server |
| Uso em produção | ⛔ Bloqueado por design (sem deploy/HTTPS e SMTP obrigatório) |

## O que está pronto

### Fundação (Passo 1)

- [x] Configuração tipada e validada por Zod (`config/env.ts`) — falha rápida.
- [x] SQLite nativo do Node com migrações versionadas (`schema_migrations`).
- [x] Autenticação passwordless: `request-code`, `verify-code`, `me`, `logout`.
- [x] Código de 6 dígitos com HMAC, TTL, uso único, 5 tentativas e cooldown.
- [x] Sessões opacas em cookie `httpOnly` com hash no banco e expiração.
- [x] CSRF double-submit + checagem de `Origin` + `SameSite=Lax`.
- [x] Rate limit global e específico para login, com store compartilhado em SQLite.
- [x] CRUD de projetos isolado por `user_id` (sem IDOR).
- [x] Perfil com schema estrito (rejeita `role`).
- [x] `SUPER_ADMIN` restrito ao e-mail configurado; rebaixamento automático dos
      demais no boot.
- [x] Painel admin somente-leitura (`GET /admin/users`).
- [x] Auditoria de eventos e logs estruturados com `requestId`.
- [x] Helmet, CSP em produção, body limit e erros sem stack trace.
- [x] Mailer real via SMTP (`nodemailer`), console apenas em dev, boot bloqueado
      em produção sem SMTP.
- [x] Migrações numeradas com checksum SHA-256, baseline para bancos do Passo 1 e
      backup `VACUUM INTO` antes de migração destrutiva.

### Motor de IA (Passo 2)

- [x] Provedores modulares: `mock` (offline explícito), `ollama` (local) e
      `openai-compatible`. Chaves somente no backend; `mock` proibido em produção.
- [x] Chat persistido com conversas gerais ou vinculadas a projeto.
- [x] Smart Context: seleção por relevância ou escolha explícita, limite de
      arquivos/tokens, truncamento explícito, exclusão de caminhos sensíveis.
- [x] Redaction de segredos antes do modelo e do prompt interno na saída.
- [x] Heurísticas de prompt injection com flag por arquivo, aviso e auditoria.
- [x] Memória de conversa com orçamento e indicação de corte.
- [x] Propostas `create/update/delete` em JSON fechado, com hash das operações,
      expiração e validação de caminho/permissão.
- [x] Aprovação humana com `operationsHash`, detecção de arquivo obsoleto e frase
      forte `APROVAR-XXXXXXXX` para exclusões/dependências/Docker/`.github`.
- [x] Aplicação transacional com revisão por arquivo e status `applied`.
- [x] Workspace virtual de arquivos por projeto, com editor, limites e revisões.
- [x] Limites de tokens diário/por conversa/por mensagem/contexto e custo opcional.
- [x] Rate limit dedicado para chat e aprovação de propostas.
- [x] Operações (`ai_operations`) com início/fim/status/erro e abort.
- [x] Auditoria append-only com triggers que rejeitam `UPDATE`/`DELETE`.
- [x] Parada de emergência persistida no banco, validada em cada mensagem e com
      abort das chamadas em andamento.
- [x] Painel do proprietário: status, tokens, operações, auditoria, stop/resume.
- [x] Nenhuma ferramenta de execução ou escrita para o modelo.

### Frontend (Passo 1 + 2)

- [x] Login em duas etapas com cooldown de reenvio.
- [x] Sessão restaurada no reload via `/auth/me`.
- [x] Layout com sidebar, topbar, temas escuro/claro e responsividade mobile.
- [x] Home com composer real da Xpandz AI e status do provedor.
- [x] Lista, criação, edição e exclusão de projetos com confirmação.
- [x] Chat completo em `/chat` com histórico de conversas e sugestões.
- [x] Workspace do projeto com abas Xpandz AI, Arquivos e Propostas.
- [x] Revisão de proposta com diff, hash, expiração, frase forte e ações.
- [x] Editor de arquivos com revisões e restauração.
- [x] Painel administrativo de usuários e de controle da IA.
- [x] Estados de carregamento, vazio, erro e toasts.
- [x] Nenhuma feature falsa: execução/testes aparecem como indisponíveis.

### Qualidade e documentação

- [x] TypeScript `strict` em ambos os pacotes.
- [x] 53 testes de API com banco em memória e provedor injetável.
- [x] CI no GitHub Actions: typecheck, testes e build a cada push.
- [x] `README.md`, `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `SECURITY.md`,
      `AI_ARCHITECTURE.md`, `AI_SAFETY.md`.
- [x] `docs/API.md`, `docs/DECISIONS.md`, `docs/LEARNING.md`.
- [x] Capturas reais da interface em `docs/screenshots/`.

## O que NÃO foi feito (e por quê)

| Item | Motivo | Onde retomar |
|---|---|---|
| Streaming de tokens | Não necessário para validar o fluxo seguro | `ai/providers/*` + UI |
| Execução de código/testes | Exige sandbox isolado; não existe | Passo 3, com revisão de segurança |
| Edição de arquivos reais | Workspace virtual evita escrita arbitrária | Integração com filesystem/sandbox |
| Deploy público | Depende de SMTP, TLS e hospedagem | Checklist em `SECURITY.md` |
| Colaboração/times | Exige autorização por recurso | Novo domínio `members` |
| Rate limit multi-host | SQLite cobre processos no mesmo host | Redis/banco externo |
| 2FA / passkeys | Não necessário para a fundação | Passo futuro |
| Resumo automático de conversas | Corte por orçamento já limita custo | `ai/memory.ts` |
| Retenção/expurgo de auditoria | Ainda sem política de dados | Job administrativo |

Nada acima é simulado na interface. **Nenhuma feature falsa foi implementada.**

## Verificação executada

```text
npm run typecheck   → server ✅  client ✅
npm test            → 7 arquivos, 53 testes ✅
npm run build       → client 338 kB / 101 kB gzip ✅  server ✅
```

Além disso, um **smoke test manual** no navegador com a aplicação rodando:

- login real por código (`owner@example.com`) e sessão persistida;
- chat geral com o provedor `mock-local`;
- chat por projeto, criação de proposta, revisão de diff e aplicação;
- arquivo criado no workspace com revisão `IA aprovada`;
- rejeição de proposta e atualização da lista;
- parada de emergência, bloqueio do chat, retomada e eventos na auditoria.

> Durante o teste foi corrigido um bug real de corrida: ao criar uma conversa
> nova, o carregamento assíncrono apagava a proposta exibida inline. O painel
> agora ignora o reload da conversa recém-criada. Também foi corrigido o contador
> de propostas pendentes após aplicar/rejeitar na aba Propostas.

### Cobertura dos testes

| Arquivo | Garante |
|---|---|
| `tests/auth.test.ts` | código de 6 dígitos, normalização de e-mail, cookie `HttpOnly`, bloqueio após 5 erros, sessão, logout, `SUPER_ADMIN` só do proprietário, 401 sem sessão, CSRF obrigatório |
| `tests/projects.test.ts` | CRUD completo, isolamento entre usuários (404), validação de entrada, projeto inexistente |
| `tests/security.test.ts` | headers, escalada de papel, 403 no admin, acesso do proprietário, Origin inválido, ausência de stack trace |
| `tests/migrations.test.ts` | runner, checksum, baseline, idempotência, backup |
| `tests/mailer.test.ts` | console em dev, SMTP obrigatório em produção, falha de entrega |
| `tests/rate-limit.test.ts` | store compartilhado e reset |
| `tests/ai.test.ts` | chat/persistência, proposta/aprovação, arquivo obsoleto, rejeição, frase forte, IDOR, prompt injection, redaction, campos proibidos, vazamento de prompt, auditoria imutável, limites de tokens, falha de provedor, emergência/abort, admin, CRUD/revisões e CSRF |

## Problemas conhecidos

1. **Produção bloqueada intencionalmente.** `NODE_ENV=production` exige SMTP e
   rejeita `AI_PROVIDER=mock`.
2. **Sem sandbox.** Nenhum código ou teste é executado; a resposta informa
   `tests.status = "not_run"`.
3. **Sem streaming.** Resposta única por mensagem.
4. **Rate limit/emergência em SQLite.** Compartilhados no mesmo host, não entre
   hosts distintos.
5. **Custo depende de configuração.** Sem preços por 1k tokens, não há estimativa
   em dólar.
6. **Provedor externo recebe o contexto.** Ollama local evita saída de dados; a
   escolha é explícita no `.env`.
7. **`mock` é o padrão em desenvolvimento.** Para um modelo real, configure
   Ollama.
8. **npm avisa sobre script de instalação do esbuild.** O pacote funciona; o
   aviso é do novo modelo de aprovação de scripts do npm 11.

## Próximos passos sugeridos

Ordem recomendada, cada um entregável isoladamente:

1. **Deploy controlado** — HTTPS, SMTP real, `APP_ORIGIN` e backup do banco.
2. **Streaming** — resposta incremental com cancelamento e os mesmos limites.
3. **Sandbox do Passo 3** — processo isolado, filesystem efêmero, limites de
   CPU/memória/tempo, rede bloqueada e aprovação por comando.
4. **Retenção de dados** — política e job para conversas/auditoria.
5. **Multi-host** — store compartilhado para rate limit e emergência.
6. **Colaboração** — autorização por recurso, não apenas por papel.

## Critério de conclusão do Passo 2

- [x] Chat real com provedor modular e chaves somente no backend.
- [x] Contexto por projeto, limitado e com defesa contra prompt injection.
- [x] A IA propõe mudanças e nunca escreve, aprova ou executa sozinha.
- [x] Aprovação humana com hash, expiração e frase forte para casos destrutivos.
- [x] Arquivos com revisões e workspace isolado por usuário.
- [x] Limites de tokens/custo aplicados no backend.
- [x] Auditoria append-only e operações rastreáveis.
- [x] Parada de emergência persistida, auditada e com abort em andamento.
- [x] Interface completa, responsiva e sem features falsas.
- [x] Typecheck, 53 testes e build de produção passando.
- [x] Documentação atualizada e capturas reais.
- [x] Passo 3 não iniciado.
