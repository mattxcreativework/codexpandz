# API — CodeXpandz (Passo 1)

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
| 429 | `RATE_LIMITED` | Limite de requisições |
| 429 | `CODE_COOLDOWN` | Reenvio antes do cooldown |
| 502 | `EMAIL_DELIVERY_FAILED` | Falha no envio do código |
