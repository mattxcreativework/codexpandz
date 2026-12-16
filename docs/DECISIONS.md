# Decisões de arquitetura (ADRs)

Registro curto das decisões relevantes do Passo 1. Formato inspirado em ADR:
contexto → decisão → consequências.

---

## ADR-001 — Monorepo com npm workspaces

**Contexto:** frontend e backend evoluem juntos, mas com responsabilidades
diferentes.

**Decisão:** um repositório com dois pacotes (`client/`, `server/`) e scripts na
raiz.

**Consequências:** um único clone/instalação; versões coordenadas; deploy ainda
pode separar as partes no futuro. Sem ferramentas extras de monorepo.

---

## ADR-002 — Express separado do frontend (em vez de Next.js)

**Contexto:** o produto vai crescer para API de IA, filas, agentes e automações.

**Decisão:** API Express dedicada + SPA React/Vite.

**Consequências:** fronteira clara entre interface e serviços; facilita trocar o
frontend ou expor a API para outros clientes; exige configurar proxy em dev
(resolvido no `vite.config.ts`).

---

## ADR-003 — SQLite nativo do Node (`node:sqlite`)

**Contexto:** custo zero, execução local simples, sem serviço externo.

**Decisão:** usar `node:sqlite` (Node ≥ 24), sem ORM.

**Consequências:** zero dependência nativa e zero custo; SQL explícito e
auditável. Migrar para PostgreSQL exigirá camada de repositório/migrações — por
isso o acesso a dados já está isolado em `db/` e `modules/*/service.ts`.

---

## ADR-004 — Autenticação passwordless por código de e-mail

**Contexto:** reduzir atrito e não armazenar senhas.

**Decisão:** OTP de 6 dígitos, uso único, TTL de 10 minutos, no máximo 5
tentativas, cooldown de reenvio.

**Consequências:** menos risco de vazamento de senhas; a segurança passa a
depender da entrega de e-mail (pendente de provedor real). Cadastro e login são
o mesmo fluxo.

---

## ADR-005 — Sessões opacas em cookie, não JWT

**Contexto:** necessidade de revogar sessão e evitar tokens legíveis no cliente.

**Decisão:** token aleatório em cookie `httpOnly`; banco guarda apenas o hash.

**Consequências:** logout/expiração são imediatos no servidor; sem estado
distribuído, sessões ficam na mesma instância (aceitável no Passo 1).

---

## ADR-006 — CSRF com double-submit + Origin + SameSite

**Contexto:** cookies são enviados automaticamente pelo navegador.

**Decisão:** exigir header `X-CSRF-Token` espelhando o cookie `cx_csrf` em
mutações; validar `Origin`; usar `SameSite=Lax`.

**Consequências:** proteção em profundidade sem armazenar token por sessão.
Rotação de token e binding por sessão ficam como evolução.

---

## ADR-007 — Validação com Zod no backend

**Contexto:** nunca confiar apenas no frontend.

**Decisão:** todo corpo/params são validados por schema; erros retornam 400 com
detalhes de campo.

**Consequências:** mensagens consistentes, testes previsíveis e contratos
explícitos. O frontend também valida para UX, mas não é a fonte da verdade.

---

## ADR-008 — CSS próprio com design tokens (sem framework)

**Contexto:** identidade visual premium, poucas dependências, controle fino.

**Decisão:** CSS modular por camada (`base`, `components`, `layout`, `pages`) com
variáveis para tema claro/escuro.

**Consequências:** zero dependência de UI; exige disciplina de nomenclatura.
Componentes reutilizáveis já concentram o estilo.

---

## ADR-009 — ConsoleMailer bloqueado em produção

**Contexto:** ainda não há provedor de e-mail transacional; imprimir códigos em
logs de produção seria uma falha grave.

**Decisão:** o servidor recusa iniciar com `NODE_ENV=production` enquanto o
mailer real não existir.

**Consequências:** impossível publicar acidentalmente um login inseguro; a
primeira tarefa de deploy é integrar um provedor gratuito (ex.: SMTP próprio).

---

## ADR-010 — Nenhum motor de IA no Passo 1

**Contexto:** o escopo do Passo 1 é fundação, não produto completo.

**Decisão:** a UI sinaliza “Em breve/Planejado” e nada simula respostas de IA.

**Consequências:** produto honesto e base pronta; a integração de IA terá
contratos próprios (streaming, contexto, tokens) no Passo 2.

---

## ADR-011 — Provedores de IA plugáveis com `mock` explícito

**Contexto:** custo zero e nenhuma dependência obrigatória de serviço pago, sem
fingir IA real em demonstração.

**Decisão:** interface `AiProvider` com `mock`, `ollama` (local) e
`openai-compatible`. `mock` é o padrão em dev, diz que é mock e é rejeitado no
boot em produção. Chaves ficam apenas no servidor.

**Consequências:** testes rodam sem rede; o usuário escolhe um modelo real local
(Ollama) ou compatível. Streaming ainda não faz parte do contrato implementado.

---

## ADR-012 — IA só propõe; escrita exige aprovação humana

**Contexto:** dar escrita direta ao modelo tornaria prompt injection uma falha
catastrófica.

**Decisão:** o modelo emite um bloco `xpandz-proposal` com `create/update/delete`.
O backend valida schema fechado, caminho, permissão, existência e hash; o usuário
aprova; só então uma transação grava arquivo + revisão.

**Consequências:** uma camada extra de UX e estado, mas a única transição de
texto para escrita passa por sessão humana e hash. A IA não tem ferramenta de
escrita, comando ou execução.

---

## ADR-013 — Workspace virtual em SQLite, não filesystem

**Contexto:** escrever arquivos reais do host exigiria sandbox, permissões e
abriria path traversal.

**Decisão:** arquivos do projeto vivem em `project_files`, com revisões em
`project_file_revisions`; caminhos são relativos e validados.

**Consequências:** isolamento forte e deploy simples; não edita o repositório
hospedeiro. Integração com filesystem real fica para o Passo 3, junto do sandbox.

---

## ADR-014 — Aprovação amarrada ao hash das operações

**Contexto:** entre revisar e clicar, o conteúdo ou o arquivo pode mudar; um
cliente malicioso pode tentar aprovar outra coisa.

**Decisão:** `operationsHash = sha256(canonical(operations))` é exibido e exigido
na aprovação; hashes base detectam arquivo obsoleto; operações sensíveis exigem a
frase `APROVAR-XXXXXXXX` derivada do hash.

**Consequências:** aprovação não pode ser forjada nem reaproveitada; propostas
expiram e não podem ser reaplicadas. Custo pequeno de UX em troca de integridade.

---

## ADR-015 — Limites e emergência no backend, persistidos no banco

**Contexto:** orçamento de tokens e parada de emergência não podem depender da UI
nem de memória do processo.

**Decisão:** limites por usuário/conversa/mensagem/contexto checados antes da
chamada; estado de emergência em `app_settings`; `AbortController` por operação;
auditoria append-only por trigger.

**Consequências:** múltiplos processos no mesmo SQLite compartilham limites e
parada; multi-host exige store externo. A retomada é sempre explícita e auditada.
