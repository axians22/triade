# Plano · Tríade Fase 1

Data: 29/11/2026 · Design doc: [ideia-2026-11-29-triade-fase1.md](ideia-2026-11-29-triade-fase1.md) · Arquitetura: [arquitetura.md](arquitetura.md) · ADRs: [0001–0013](adr/)

## 1. Fluxo de dados

```
Login:     web ─(ID token Google)─▶ api/auth ─verifica─▶ cria Session ─▶ cookie
1º admin:  sem admin no banco ─▶ api gera código (hash no banco, texto no log) ─▶ web /setup ─▶ vira admin
Canal:     web ─▶ api/channels/connect ─▶ URL Google (state assinado) ─▶ callback ─▶ tokens AES-GCM ─▶ channels.list(mine)
Vídeo:     web New video ─▶ api cria Video(QUEUED) + VideoJob(SCRIPT)
           worker: SCRIPT (norte + IA gratuita) ─▶ RENDER (MoneyPrinterTurbo) ─▶ UPLOAD (privado) ─▶ UPLOADED
```

## 2. Estados

**Vídeo:** `QUEUED → SCRIPTING → SCRIPTED → RENDERING → RENDERED → UPLOADING → UPLOADED`; qualquer etapa → `FAILED` (com motivo e etapa); `FAILED → QUEUED` por "Retry" (staff); `QUEUED`/`FAILED` → `CANCELLED` (staff).
Transição inválida é erro (função pura `nextState`, testada em tabela).

**Job:** `PENDING → RUNNING → DONE`; `RUNNING → PENDING` (nova tentativa, `runAfter` com espera crescente 30 s × 2ⁿ, máx. 5) ou `→ DEAD` (definitivo). `lockedUntil` vencido = job abandonado, volta a `PENDING`.

**Token do canal:** `connected` → `expiring` (≤ 2 dias dos 7) → `expired`; `error` quando o Google recusa. Calculado a partir de `connectedAt` e da resposta do Google.

## 3. Casos de borda

| Caso | Comportamento |
|---|---|
| Dois workers ou dois cliques | `FOR UPDATE SKIP LOCKED` + chave única `(videoId, step)`: um job por etapa |
| API reinicia durante RENDER | O id da tarefa do MoneyPrinterTurbo fica no job; ao voltar, consulta a mesma tarefa em vez de criar outra |
| IA devolve JSON inválido ou vazio | Tenta o próximo provedor da ordem; todos falham → `FAILED: script_invalid` |
| Cota da IA (429) | Próximo provedor; todos em 429 → nova tentativa com espera |
| MoneyPrinterTurbo fora do ar | Nova tentativa; após 5 → `FAILED: factory_unavailable` |
| MP4 ausente, vazio ou > 256 MB | `FAILED: render_invalid` |
| Token expirado no UPLOAD | `FAILED: token_expired`, canal marcado `expired`, alerta no painel; nenhuma nova tentativa |
| Cota do YouTube esgotada | Volta a `PENDING` com `runAfter` = meia-noite do Pacífico |
| Segundo canal com o mesmo nicho + idioma | 409 `channel_exists` |
| Código de instalação errado | 403, com limite de 5 tentativas por minuto |
| Admin tira o próprio papel e é o último admin | 409 `last_admin` |
| Norte editado com vídeo na fila | O vídeo usa a versão do norte gravada quando foi criado |

## 4. Segurança

- Sessão: cookie `HttpOnly`, `Secure` (em produção), `SameSite=Lax`, checagem de `Origin` nas rotas que mudam dados (copiado do scalex).
- Papéis por rota: `@AdminOnly` (Settings da IA, chaves, usuários, canais, norte), `@StaffOnly` (fila, novo vídeo, retry, formato e voz), `@Public` (health, login, callback do OAuth).
- OAuth: `state` assinado com HMAC e prazo de 10 min; `redirect_uri` fixo pela configuração.
- Segredos: tokens e chaves das IAs cifrados com AES-GCM; chave em `TOKEN_ENCRYPTION_KEY` (32 bytes); nada disso em log nem em resposta da API (chaves aparecem como `••••1234`).
- Entrada: zod em todo corpo e parâmetro; tema ≤ 200 caracteres, "como vai ser" ≤ 1.000, norte ≤ 10.000.
- Prompt: tema e "como vai ser" entram como dados delimitados no prompt, nunca como instrução de sistema.
- factory só na rede interna; caminho do MP4 validado (dentro de `./data/videos`).

## 5. Matriz de testes

| Área | Unidade | Integração (API + Postgres de teste) | Painel |
|---|---|---|---|
| Config | env válido, inválido, sem eco de valor | app não sobe sem variável obrigatória | — |
| Auth | verificador Google (dublê), cookie | login, logout, rota protegida 401/403 por papel | tela de login, "aguarde acesso" |
| 1º admin | gerar, hash, uso único | sem admin → código → admin; segundo uso 403; limite | tela do código |
| Usuários | regra do último admin | listar, mudar papel | página Users |
| Settings | schema e padrões | GET/PUT admin; PUT staff só formato/voz | página Settings |
| IA | ordem de reserva, erros (429, timeout, JSON) | teste de chave (HTTP dublê com msw) | botão "test key" |
| Nichos/norte | validação, versionamento | CRUD, versão nova a cada edição | página Niche |
| Canais | estado do token, unicidade nicho+idioma | connect → callback (Google dublê) → canal salvo cifrado | página Channels |
| Fila | `nextState`, backoff, lock vencido | claim concorrente (2 workers), retomada após "reinício" | — |
| SCRIPT | montagem do prompt com norte | job SCRIPT com IA dublê → SCRIPTED | — |
| RENDER | cliente do MoneyPrinterTurbo (contrato) | job RENDER com fábrica dublê → RENDERED; retomada pela tarefa | — |
| UPLOAD | — | job UPLOAD com YouTube dublê → UPLOADED privado; token expirado | — |
| Vídeos | — | criar, listar, retry, cancelar, permissões | New video, Videos |
| Ponta a ponta | — | QA com serviços reais quando houver chaves | — |

## 6. Passos da implementação

Cada passo: teste primeiro, código mínimo, suíte inteira verde, commit (inglês, sem assinatura de IA), card no board.

| # | Passo | Teste | Pronto quando |
|---|---|---|---|
| 1 | Esqueleto: `api/` (Nest + `GET /api/health`), `web/` (Vite), `docker-compose.yaml` com Postgres, `.gitignore`, oxlint | e2e do health | `npm test` verde nas duas pastas |
| 2 | Config com zod + Prisma (User, Session, SetupCode, Settings) + migration + helpers de banco de teste | env spec; migration aplica no `_test` | API sobe com `.env.example` preenchido |
| 3 | Erros (`AppException`, `ErrorCode`, filtro) copiados do scalex | spec do filtro | erro sai como `{ error }` |
| 4 | Auth copiado do scalex sem Microsoft/GitHub/LinkedIn: verificador Google, sessão, cookie, guard, decorators | specs copiados + 401/403 por papel | login com ID token de dublê funciona |
| 5 | Código de instalação do 1º admin | uso único, hash, limite, sem admin só | log mostra o código uma vez |
| 6 | Usuários: listar e mudar papel (do admin-users do scalex) | último admin protegido | admin promove moderador |
| 7 | Cifra AES-GCM + Settings (schema, padrões, seed; rota staff só formato/voz) | specs | Settings lê e grava com limites |
| 8 | IAs gratuitas: openai-compat, ordem de reserva, chaves cifradas, catálogo de modelos, teste de chave (sem Claude, OpenAI, AIML, Bytez) | msw para cada erro | "test key" responde ok com dublê |
| 9 | Nichos e norte versionado | CRUD + versão | norte salvo com versão |
| 10 | Canais do YouTube: connect, callback, tokens cifrados, `channels.list`, estado do token, nicho+idioma único | Google dublê | canal conectado aparece com expiração |
| 11 | Vídeos + fila: domínio de estados, worker com SKIP LOCKED, backoff, lock vencido, retry e cancel | tabela de estados; 2 workers concorrentes | job anda sozinho com etapas dublês |
| 12 | Etapa SCRIPT: prompt com norte + IA + validação zod | IA dublê | vídeo chega a SCRIPTED |
| 13 | `factory/`: compose do MoneyPrinterTurbo 1.3.11 (após `/verificar-skill`) + cliente `VideoFactory` | contrato com servidor dublê | vídeo chega a RENDERED com MP4 dublê |
| 14 | Etapa UPLOAD: envio resumível privado, renovação de token, cota | YouTube dublê | vídeo chega a UPLOADED |
| 15 | Web: AuthContext, Sign in with Google, "waiting for access", tela do código (do scalex) | Testing Library | login no navegador com dublê |
| 16 | Web: Settings e Users | Testing Library | admin edita Settings e papéis |
| 17 | Web: Channels (connect, estado, expiração) e Niches (norte) | Testing Library | fluxo visível ponta a ponta com dublês |
| 18 | Web: New video e Videos (estados, retry, cancel, atualização automática) | Testing Library | moderador cria e acompanha um vídeo |
| 19 | `docker-compose.yaml` completo (db, api, web, factory) + `docker-compose.prod.yaml` (Coolify) + `.env.example` + README | `docker compose config`; health | `docker compose up` sobe tudo |
| 20 | Fumaça local com dublês; vídeo real quando houver as chaves | roteiro de QA | G1 com chaves reais, ou pendência registrada |

## 7. Dependências

Mesmas versões do scalex (já testadas juntas), salvo onde indicado.

**api:** `@nestjs/common` `@nestjs/core` `@nestjs/platform-express` 12.3.2, `@nestjs/config` 12.0.1, `@nestjs/schedule` 12.0.2 (checagem de expiração dos tokens), `@prisma/client` e `@prisma/adapter-pg` 7.10.1, `pg` 8.23.1, `zod` 4.6.7, `google-auth-library` 11.3.1, **`@googleapis/youtube` 40.1.0** (só o cliente do YouTube, em vez do `googleapis` inteiro), `openai` 7.45.1 (cliente dos provedores compatíveis; sem uso de modelos pagos), `undici` 8.12.3, `reflect-metadata` 0.2.2, `rxjs` 7.8.2.
**api (dev):** `prisma` 7.10.1, `@nestjs/cli` e `@nestjs/schematics` 12.0.11, `@nestjs/testing` 12.3.2, `typescript` 6.0.3, `vitest` 5.0.5, `unplugin-swc` 2.0.0, `@swc/core` 1.16.20, `supertest` 7.3.1, `msw` 3.0.3, `oxlint` 1.90.0, `@types/express` 5.0.6, `@types/node` 24.19.2, `@types/pg` 8.23.1, `@types/supertest` 7.2.1.
**web:** `react` e `react-dom` 19.3.1, `react-router` 8.5.1.
**web (dev):** `vite` 8.3.5, `@vitejs/plugin-react` 6.1.2, `tailwindcss` e `@tailwindcss/vite` 4.3.3, `typescript` 6.0.3, `vitest` 5.0.5, `jsdom` 30.1.3, `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/jest-dom` 7.0.1, `@testing-library/user-event` 14.6.8, `@types/react` e `@types/react-dom` 19.3.0, `@types/node` 24.19.2, `oxlint` 1.90.0.
**Imagens Docker:** `postgres:18-alpine`, `node:24-alpine`, MoneyPrinterTurbo 1.3.11 (imagem construída a partir da tag `v1.3.11`, depois do `/verificar-skill`).

## 8. Fora deste plano

Descoberta, Radar, webgate, anti-cópia, métricas, aprendizado, alertas de canal faltando por idioma, modo automático, Shorts cortados, Stable Diffusion, deploy no Coolify.
