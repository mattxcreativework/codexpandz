# CodeXpandz — Security

Modelo de ameaças, controles implementados e o que **ainda falta** para um
deploy público. Segurança é tratada como requisito de produto, não como
checklist cosmético.

> Escopo: autenticação, sessão, contas, projetos, motor de IA, propostas e
> workspace virtual de arquivos. Ainda **não há execução de código** de usuário
> ou de modelo.

---

## 1. Ativos protegidos

| Ativo | Por que importa | Onde vive |
|---|---|---|
| Acesso à conta | Sem senha, o e-mail é a chave de entrada | `login_codes`, mailer |
| Sessão | Permite agir como o usuário | cookie + `sessions` |
| Projetos e arquivos | Conteúdo privado do usuário | `projects`, `project_files` |
| Conversas de IA | Podem conter dados sensíveis | `ai_conversations`, `ai_messages` |
| Chaves de IA | Custo e acesso a provedores | ambiente do servidor |
| Aprovação de mudanças | Última barreira antes da escrita | `ai_proposals` |
| Papel `SUPER_ADMIN` | Único nível administrativo | `users.role` |
| Segredo de servidor | HMAC dos códigos | `SESSION_SECRET` |
| Dados de auditoria | Rastrear abuso e incidentes | `audit_events`, `ai_audit_events` |
| Parada de emergência | Cortar custo/abuso | `app_settings` |

## 2. Modelo de ameaças (STRIDE resumido)

| Ameaça | Cenário concreto | Controle |
|---|---|---|
| **Spoofing** | Alguém tenta entrar como outro usuário | código de 6 dígitos enviado ao e-mail; uso único; TTL curto |
| **Tampering** | Alterar `role` no corpo da requisição | schema `.strict()` em `PATCH /users/me`; papel nunca vem do cliente |
| **Repudiation** | Negar uma ação administrativa | auditoria com evento, e-mail, IP e metadados |
| **Information disclosure** | Descobrir se um e-mail existe | resposta genérica em `request-code`; `404` em recurso de terceiros |
| **Denial of service** | Flood de códigos, mensagens ou propostas | rate limit global e por rota; cooldown; body limit; orçamento de tokens |
| **Elevation of privilege** | Virar `SUPER_ADMIN` ou ampliar poderes da IA | papel só derivado de `SUPER_ADMIN_EMAIL`; matriz de autoridade estática; IA não aprova nada |

Vetores adicionais: CSRF, XSS, clickjacking, session fixation, IDOR, prompt
injection, vazamento de prompt/segredos, autoaprovação, corrida de arquivo,
abuso de custo e negação por esgotamento de tokens.

## 3. Controles por área

### 3.1 Autenticação

- Código de **6 dígitos** gerado com `crypto.randomInt`.
- Armazenado como `HMAC-SHA256(SESSION_SECRET, email + ":" + code)` — o banco
  nunca contém o código em claro.
- **TTL de 10 minutos**, **máximo 5 tentativas**, **uso único**.
- Emissão de um novo código invalida os anteriores do mesmo e-mail.
- **Cooldown de 60 s** por e-mail e **10 requisições / 15 min** por IP.
- Comparação com `timingSafeEqual` (tempo constante).
- Resposta de `request-code` é sempre a mesma, independente de a conta existir.
- Falha de entrega remove o código e retorna `502 EMAIL_DELIVERY_FAILED`.

### 3.2 Sessão

- Token de 32 bytes aleatórios; o banco guarda apenas `sha256(token)`.
- Cookie `cx_session` com `HttpOnly`, `SameSite=Lax`, `Path=/` e `Secure` em
  produção.
- Validação de expiração em **toda** requisição autenticada.
- Logout apaga a linha da sessão — revogação imediata.
- Sem JWT: nada sensível legível no cliente e nenhuma janela de token válido
  após revogação.

### 3.3 CSRF

Três camadas independentes:

1. **Double-submit cookie**: `cx_csrf` deve ser espelhado no header
   `X-CSRF-Token` em métodos não seguros; comparação em tempo constante.
2. **SameSite=Lax**: cookies não acompanham POST cross-site.
3. **Origin check**: `Origin` diferente de `APP_ORIGIN` em escrita → `403`.

As rotas de IA e de arquivos reutilizam exatamente o mesmo middleware; a
aprovação de proposta também exige CSRF.

### 3.4 Autorização

- `requireAuth` resolve a sessão e injeta `req.auth`.
- `requireSuperAdmin` compara o papel vindo do **banco**, não do cliente.
- `SUPER_ADMIN` é atribuído apenas no boot, se `users.email === SUPER_ADMIN_EMAIL`.
- `enforceSingleSuperAdmin` rebaixa qualquer outra conta com esse papel.
- Não existe endpoint para listar, promover ou alterar papéis.
- Toda query de projeto, arquivo, conversa, proposta e uso filtra por `user_id`;
  recurso de terceiros → `404`.
- A matriz de autoridade da IA (`ai/policy.ts`) é estática:
  - `USER`: `ai:chat`, `project:read`, `files:read|create|update|delete`,
    `proposal:create|approve`.
  - `SUPER_ADMIN`: tudo acima + `ai:control`, `audit:read`.
- A IA **não** pode conceder permissões, desativar segurança, aprovar ou aplicar
  as próprias propostas.

### 3.5 Entrada e saída

- **Zod** valida body e params; schemas usam `.strict()` em pontos sensíveis.
- Limites: nome ≤ 80, descrição ≤ 500, mensagem de IA ≤
  `AI_MAX_MESSAGE_CHARS`, proposta ≤ 20 operações, arquivo ≤ 200 KB.
- Express `json({ limit: '32kb' })`; respostas grandes são controladas pelo
  motor.
- Queries com **prepared statements** — sem concatenação de SQL.
- Erros retornam envelope estável sem stack trace.
- `x-powered-by` desabilitado; `x-request-id` em todas as respostas.

### 3.6 IA

Detalhes completos em [`AI_SAFETY.md`](./AI_SAFETY.md). Resumo:

- Conteúdo de arquivos é dado não confiável em `<untrusted_context>` com boundary
  aleatório; tags internas são neutralizadas.
- Heurísticas de prompt injection marcam arquivos suspeitos e geram auditoria.
- Segredos conhecidos e padrões (`sk-...`, chaves privadas, AWS, GitHub, campos
  `password/token/api_key`) são redigidos antes e depois do modelo.
- Saída do modelo passa por redaction de fragmentos do system prompt e limite de
  caracteres.
- Propostas são validadas por schema fechado (apenas `create/update/delete` de
  arquivo), com hash das operações e expiração.
- Aprovação exige sessão do dono, CSRF, hash exato e, para operações
  destrutivas/sensíveis, a frase forte.
- Arquivos alterados entre proposta e aprovação invalidam a aplicação.
- Chaves de provedor ficam apenas no servidor; `mock` é proibido em produção.

### 3.7 Cabeçalhos e transporte

- **Helmet**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy:
  no-referrer`, HSTS em produção.
- **CSP** ativa em produção quando há build: `default-src 'self'`, sem `eval`,
  `object-src 'none'`, `frame-ancestors 'none'`, `connect-src 'self'`.
- `trust proxy` desligado por padrão.

### 3.8 Auditoria e observabilidade

Do Passo 1: `auth.user_registered`, `auth.code_requested`,
`auth.code_delivery_failed`, `auth.code_rejected`, `auth.login_succeeded`,
`auth.logout`, `project.created|updated|deleted`, `admin.users_listed`.

Do Passo 2: `ai.chat.started|completed|failed|aborted`, `ai.context.selected`,
`ai.proposal.created|denied|applied|rejected`, `ai.emergency.stop|resume`,
`ai.output.redacted`, `ai.conversation.created|renamed|deleted`,
`files.created|updated|deleted`.

`ai_audit_events` é **append-only** por trigger no SQLite: `UPDATE` e `DELETE`
falham. Metadados são sanitizados (chaves sensíveis → `[REDACTED]`, strings
truncadas, profundidade limitada). Logs são JSON com `requestId`.

Também são registradas operações (`ai_operations`) com status `running`,
`completed`, `failed` ou `aborted`, o que permite detectar chamadas presas.

## 4. Riscos residuais (conscientes)

| Risco | Impacto | Mitigação atual | Próximo passo |
|---|---|---|---|
| Código em log de desenvolvimento | Acesso indevido se logs vazarem | `ConsoleMailer` só em dev; boot bloqueado em produção | provedor de e-mail real |
| Dependência do e-mail | Comprometer o e-mail compromete a conta | TTL curto, uso único, cooldown | 2FA opcional / passkeys |
| Força bruta distribuída | 10⁶ combinações | 5 tentativas + rate limit por IP | rate limit por e-mail e por ASN |
| Rate limit em SQLite | Cobre processos no mesmo host, não multi-host | store compartilhado no arquivo do banco | Redis para múltiplos hosts |
| Enumeração de e-mail pelo `verify-code` | Resposta igual para código errado e e-mail inexistente | mensagem única `INVALID_CODE` | manter em novos fluxos |
| Sem MFA | Conta depende de um fator | — | planejado para contas sensíveis |
| CSRF token sem binding de sessão | Token de outro contexto | Origin + SameSite + rotação por login | rotacionar por sessão |
| Prompt injection por heurística | Conteúdo malicioso pode não ser detectado | isolamento + validação de proposta + aprovação humana | testes adversariais contínuos |
| Provedor externo | Contexto sai da máquina | Ollama local documentado; mock não usa rede | política de dados por provedor |
| Sem sandbox | Não é possível rodar testes com segurança | execução simplesmente não existe | sandbox dedicado no Passo 3 |
| Sem retenção de conversas/auditoria | Dados acumulam | — | política de retenção e expurgo |
| Sem deploy/HTTPS real | `Secure` e HSTS não exercitados | documentado como pendência | deploy com TLS |

## 5. Regras do repositório

- **Nunca** commitar `.env`, banco (`server/data/*.db`), backups ou segredos.
  `.gitignore` cobre esses caminhos; `.env.example` contém apenas placeholders.
- `SESSION_SECRET` deve ter ≥ 32 caracteres e ser gerado aleatoriamente.
- Chaves de IA (`AI_OPENAI_API_KEY`, senha SMTP) nunca vão para o cliente, logs,
  auditoria ou respostas de erro.
- Trocar o segredo invalida códigos pendentes e derruba sessões na prática.
- Revisar qualquer PR que toque em `middleware/`, `modules/auth/`, `ai/policy.ts`,
  `ai/proposals.ts` ou `config/`.

## 6. Resposta a incidentes (esboço)

1. **Suspeita de sessão comprometida:** apagar sessões do usuário ou rotacionar
   `SESSION_SECRET` para derrubar todas.
2. **Abuso de códigos:** bloquear IP/e-mail, revisar `auth.code_rejected` e
   `auth.code_requested`.
3. **Abuso/custo de IA:** acionar a **parada de emergência** no painel do
   proprietário; revisar `ai_operations` e `ai_usage`.
4. **Proposta suspeita:** rejeitar, revisar `ai.proposal.created` e
   `ai.context.selected`; conferir arquivos e revisões.
5. **Vazamento de segredo:** rotacionar `SESSION_SECRET` e chaves de provedor,
   revisar `.env` e logs, forçar novo login.
6. **Registro do ocorrido:** data, vetor, contas afetadas, ação e prevenção.

## 7. Checklist antes do primeiro deploy público

- [ ] Implementar `Mailer` real (SMTP/API) e remover o bloqueio de produção.
- [ ] Configurar `AI_PROVIDER` real (mock é rejeitado em produção).
- [ ] Servir tudo via **HTTPS** com `Secure`, HSTS e `APP_ORIGIN` correto.
- [ ] `TRUST_PROXY=true` apenas se houver proxy confiável.
- [ ] Banco em volume persistente com backup.
- [ ] Rate limit/emergência compartilhados se houver mais de um host.
- [ ] Monitoramento de erros e alerta para picos de `code_rejected`,
      `ai.chat.failed` e `ai.emergency.stop`.
- [ ] Política de privacidade, retenção de conversas e de auditoria.
- [ ] Revisar CSP para os domínios reais do frontend.
- [ ] Revisar limites de tokens/custo para o modelo escolhido.

Enquanto esse checklist não estiver completo, **o servidor não inicia em
produção por design** — é uma trava de segurança, não um bug.
