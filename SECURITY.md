# CodeXpandz — Security

Modelo de ameaças, controles implementados e o que **ainda falta** para um
deploy público. Segurança é tratada como requisito de produto, não como
checklist cosmético.

> Escopo: Passo 1 (autenticação, sessão, contas, projetos). Não há motor de IA
> nem execução de código de usuário nesta etapa.

---

## 1. Ativos protegidos

| Ativo | Por que importa | Onde vive |
|---|---|---|
| Acesso à conta | Sem senha, o e-mail é a chave de entrada | `login_codes`, mailer |
| Sessão | Permite agir como o usuário | cookie + `sessions` |
| Projetos | Conteúdo privado do usuário | `projects` |
| Papel `SUPER_ADMIN` | Único nível administrativo | `users.role` |
| Segredo de servidor | HMAC dos códigos | `SESSION_SECRET` |
| Dados de auditoria | Rastrear abuso e incidentes | `audit_events` |

## 2. Modelo de ameaças (STRIDE resumido)

| Ameaça | Cenário concreto | Controle |
|---|---|---|
| **Spoofing** | Alguém tenta entrar como outro usuário | código de 6 dígitos enviado ao e-mail; uso único; TTL curto |
| **Tampering** | Alterar `role` no corpo da requisição | schema `.strict()` em `PATCH /users/me`; papel nunca vem do cliente |
| **Repudiation** | Negar uma ação administrativa | `audit_events` com evento, e-mail, IP e metadados |
| **Information disclosure** | Descobrir se um e-mail existe | resposta genérica em `request-code`; `404` em projeto de terceiros |
| **Denial of service** | Flood de códigos ou tentativas | rate limit global + por rota; cooldown por e-mail; body limit 32 kb |
| **Elevation of privilege** | Virar `SUPER_ADMIN` | papel só derivado de `SUPER_ADMIN_EMAIL` no boot; sem rota de promoção |

Vetores adicionais considerados: CSRF, XSS, clickjacking, session fixation,
enumeração de IDs (IDOR), vazamento de segredos em logs e força bruta de código.

## 3. Controles implementados

### 3.1 Autenticação

- Código de **6 dígitos** gerado com `crypto.randomInt`.
- Armazenado como `HMAC-SHA256(SESSION_SECRET, email + ":" + code)` — o banco
  nunca contém o código em claro.
- **TTL de 10 minutos**, **máximo 5 tentativas**, **uso único**.
- Emissão de um novo código invalida os anteriores do mesmo e-mail.
- **Cooldown de 60 s** por e-mail e **10 requisições / 15 min** por IP.
- Comparação com `timingSafeEqual` (tempo constante).
- Resposta de `request-code` é sempre a mesma, independente de a conta existir.
- Falha de entrega remove o código e retorna `502 EMAIL_DELIVERY_FAILED`
  (nunca “enviamos” um código que não saiu).

### 3.2 Sessão

- Token de 32 bytes aleatórios; o banco guarda apenas `sha256(token)`.
- Cookie `cx_session` com `HttpOnly`, `SameSite=Lax`, `Path=/` e `Secure` em
  produção. Sem `Domain`, reduzindo escopo.
- Validação de expiração em **toda** requisição autenticada.
- Logout apaga a linha da sessão — revogação imediata, não apenas limpeza de
  cookie.
- Sem JWT: nada sensível legível no cliente e nenhuma janela de token válido
  após revogação.

### 3.3 CSRF

Três camadas independentes:

1. **Double-submit cookie**: `cx_csrf` (JS pode ler) deve ser espelhado no header
   `X-CSRF-Token` em métodos não seguros; comparação em tempo constante.
2. **SameSite=Lax**: cookies não acompanham POST cross-site.
3. **Origin check**: `Origin` diferente de `APP_ORIGIN` em escrita → `403`.

O cliente envia o header automaticamente em `client/src/lib/api.ts`.

### 3.4 Autorização

- `requireAuth` resolve a sessão e injeta `req.auth`.
- `requireSuperAdmin` compara o papel vindo do **banco**, não do cliente.
- `SUPER_ADMIN` é atribuído apenas no boot, se `users.email === SUPER_ADMIN_EMAIL`.
- `enforceSingleSuperAdmin` rebaixa qualquer outra conta com esse papel.
- Não existe endpoint para listar, promover ou alterar papéis.
- Toda query de projeto filtra por `user_id`; recurso de terceiros → `404`.

### 3.5 Entrada e saída

- **Zod** valida body e params; limites de tamanho (nome ≤ 80, descrição ≤ 500,
  e-mail válido, código exatamente 6 dígitos).
- Express `json({ limit: '32kb' })`.
- Queries com **prepared statements** — sem concatenação de SQL.
- Erros retornam envelope estável `{ error: { code, message, details?, requestId } }`
  **sem stack trace**.
- `x-powered-by` desabilitado; `x-request-id` em todas as respostas.

### 3.6 Cabeçalhos e transporte

- **Helmet**: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy:
  no-referrer`, HSTS em produção.
- **CSP** ativa em produção quando há build: `default-src 'self'`, sem `eval`,
  `object-src 'none'`, `frame-ancestors 'none'`, `connect-src 'self'`.
- `trust proxy` desligado por padrão (evita spoof de IP em rate limit).

### 3.7 Auditoria e observabilidade

Eventos registrados: `auth.user_registered`, `auth.code_requested`,
`auth.code_delivery_failed`, `auth.code_rejected`, `auth.login_succeeded`,
`auth.logout`, `project.created|updated|deleted`, `admin.users_listed`.

Logs são JSON estruturados com `requestId`, permitindo correlacionar resposta e
evento sem expor dados sensíveis.

## 4. Riscos residuais (conscientes)

| Risco | Impacto | Mitigação atual | Próximo passo |
|---|---|---|---|
| Código em log de desenvolvimento | Acesso indevido se logs vazarem | `ConsoleMailer` só em dev; boot bloqueado em produção | provedor de e-mail real |
| Dependência do e-mail | Comprometer o e-mail compromete a conta | TTL curto, uso único, cooldown | 2FA opcional / passkeys |
| Força bruta distribuída | 10⁶ combinações | 5 tentativas + rate limit por IP | rate limit por e-mail e por ASN |
| Rate limit em memória | Reinício zera contadores; não escala | suficiente para instância única | store compartilhado (Redis) |
| Enumeração de e-mail pelo `verify-code` | Resposta é igual para código errado e e-mail inexistente | mensagem única `INVALID_CODE` | manter em novos fluxos |
| Sem MFA | Conta depende de um fator | — | planejado para contas sensíveis |
| CSRF token sem binding de sessão | Token de outro contexto | Origin + SameSite + rotação por login | rotacionar por sessão |
| Sem migrations | Schema pode divergir entre ambientes | `user_version = 1` | migrações numeradas |
| Sem deploy/HTTPS real | `Secure` e HSTS não exercitados | documentado como pendência | deploy com TLS |

## 5. Regras do repositório

- **Nunca** commitar `.env`, banco (`server/data/*.db`) ou segredos.
  `.gitignore` já cobre ambos; `.env.example` contém apenas placeholders.
- `SESSION_SECRET` deve ter ≥ 32 caracteres e ser gerado aleatoriamente.
- Trocar o segredo invalida códigos pendentes (os hashes deixam de bater) e,
  na prática, exige novo login.
- Dependências: manter poucas e auditáveis (`npm audit` no CI futuro).
- Revisar qualquer PR que toque em `middleware/`, `modules/auth/` ou `config/`.

## 6. Resposta a incidentes (esboço)

1. **Suspeita de sessão comprometida:** `DELETE FROM sessions WHERE user_id = ?`
   (ou rotacionar `SESSION_SECRET` para derrubar todas).
2. **Abuso de códigos:** bloquear IP/e-mail, revisar `audit_events` por
   `auth.code_rejected` e `auth.code_requested`.
3. **Vazamento de segredo:** rotacionar `SESSION_SECRET`, revisar `.env` e logs,
   forçar novo login global.
4. **Registro do ocorrido:** data, vetor, contas afetadas, ação e prevenção.

## 7. Checklist antes do primeiro deploy público

- [ ] Implementar `Mailer` real (SMTP/API) e remover o bloqueio de produção.
- [ ] Servir tudo via **HTTPS** com `Secure`, HSTS e `APP_ORIGIN` correto.
- [ ] `TRUST_PROXY=true` apenas se houver proxy confiável.
- [ ] Banco em volume persistente com backup.
- [ ] Rate limit compartilhado (se mais de uma instância).
- [ ] Monitoramento de erros e alerta para picos de `code_rejected`.
- [ ] Política de privacidade e retenção de dados.
- [ ] Revisar CSP para os domínios reais do frontend.

Enquanto esse checklist não estiver completo, **o servidor não inicia em
produção por design** — é uma trava de segurança, não um bug.
