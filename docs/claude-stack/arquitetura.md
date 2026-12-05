# Arquitetura · Tríade (Fase 1 e Fase 2 em andamento)

Decisões: [ADRs 0001–0026](adr/). Visão de produto: [docs/04-arquitetura.md](../04-arquitetura.md) e [docs/08-aplicacao.md](../08-aplicacao.md).

```
                         Internet
  ┌────────────┐   HTTPS   │   (local: 127.0.0.1 · Coolify: domínio sslip.io)
  │ Navegador  │───────────┼──────────────────────────────────────────────────┐
  │ admin/mod  │           │                                                  │
  └────────────┘           │   ═══ fronteira de confiança: Google ou local ═══ │
                           │                                                  ▼
  ┌────────────────────────┼───────────────────────── docker compose ─────────────────────┐
  │                        │                                                               │
  │  ┌──────────────┐  /api │ ┌───────────────────────────── api (NestJS) ───────────────┐ │
  │  │ web (React)  │───────┼▶│ auth · users · settings · ai · channels · niches         │ │
  │  │ Vite build   │       │ │ videos · youtube · factory · discovery · health           │ │
  │  └──────────────┘       │ │                                                           │ │
  │                         │ │  ┌──────── worker (mesmo processo) ────────┐             │ │
  │                         │ │  │ pega video_job com SKIP LOCKED, 1 por vez│             │ │
  │                         │ │  │ SCRIPT ─▶ RENDER ─▶ UPLOAD               │             │ │
  │                         │ │  └──────────────────────────────────────────┘             │ │
  │                         │ └───────┬──────────────────────┬──────────────────┬─────────┘ │
  │                         │         │ Prisma               │ HTTP interno     │           │
  │                         │  ┌──────▼──────┐     ┌─────────▼─────────┐        │           │
  │                         │  │ Postgres 18 │     │ factory           │        │           │
  │                         │  │ dados, fila,│     │ MoneyPrinterTurbo │        │           │
  │                         │  │ tokens AES  │     │ v1.3.11 :8080     │        │           │
  │                         │  └─────────────┘     └───┬──────────┬────┘        │           │
  │                         │      sem porta pública   │ volume   │             │           │
  │                         │                          ▼ ./data/videos (MP4)    │           │
  └─────────────────────────┼──────────────────────────┼──────────┼─────────────┼───────────┘
                            │                          │          │             │
        ═══ saída para serviços externos (só HTTPS, chaves e cliente Google cifrados no banco) ═══
                            ▼                          ▼          ▼             ▼
                 Google Sign-In + OAuth        Pexels/Pixabay  Edge-TTS   IA gratuita (Gemini,
                 YouTube Data API (upload e    (imagens)       (voz)      Groq, Cerebras, OpenRouter)
                 busca da Discovery, chave)
```

## Fluxo de um vídeo

1. **Painel › New video:** canal (nicho + idioma), tema, "como vai ser". A API cria `video` em `QUEUED` e um `video_job` de etapa `SCRIPT`.
2. **SCRIPT:** o worker monta o prompt com o **norte do nicho** e chama a IA gratuita pela ordem de reserva do Settings. Resposta validada com zod: título, descrição, roteiro, termos de busca. Estado `SCRIPTED`; cria o job `RENDER`.
3. **RENDER:** o worker chama o MoneyPrinterTurbo com roteiro, termos, voz (Settings), formato e duração; guarda o id da tarefa e consulta até terminar. O MP4 fica no volume. Estado `RENDERED`; cria o job `UPLOAD`.
4. **UPLOAD:** o worker renova o token do canal se preciso e envia o MP4 como **privado**. Estado `UPLOADED` com o id do YouTube.
5. Qualquer erro: nova tentativa com espera crescente (até 5). Erro definitivo (token expirado, cota, roteiro inválido) → `FAILED` com motivo. O moderador pode reprocessar.

## Fluxo da Descoberta de nichos (Fase 2, [ADR 0015](adr/0015-descoberta-de-nichos-por-outliers.md))

1. **Painel › Discovery › Run now** (admin) ou o cron semanal (segunda 06:00 UTC): cria `discovery_run` (uma por vez, índice único parcial) e roda em segundo plano no processo da API.
2. Para cada semente × idioma (os buscados há mais tempo primeiro), com a chave `youtube` do Settings: `search.list` → `videos.list` → por canal novo `channels.list` + `playlistItems.list` + `videos.list`. Cada chamada é cobrada do orçamento antes de sair; canais ficam 7 dias em `channel_stats_cache`.
3. `ratio = views ÷ mediana dos 20 últimos vídeos do canal` (sem o próprio vídeo); outliers ≥ corte viram um `niche_candidate` com score e os 10 melhores exemplos.
4. A IA gratuita recebe os títulos como dados delimitados e devolve nome, resumo, formato e rascunho de norte (zod). Sem IA, o candidato fica sem rascunho.
5. **Create niche** cria o nicho e o norte v1 a partir do rascunho (editável depois); **Dismiss** tira da lista.

## Fronteiras de confiança

| Fronteira | Proteção |
|---|---|
| Navegador → API | Sessão em cookie `HttpOnly`/`Secure`/`SameSite`, checagem de origem, papéis por rota (`@AdminOnly`, `@StaffOnly`) |
| Modo local (`LOCAL_MODE`) | Sem login: toda requisição é o admin local embutido; só sobe com origens e `PUBLIC_URL` em loopback e nunca com `NODE_ENV=production`; checagem de origem mantida ([ADR 0014](adr/0014-modo-local-e-cliente-google-no-painel.md)) |
| Primeiro acesso | `ADMIN_EMAILS` (conta listada vira admin ao entrar) ou código de instalação de uso único, guardado só como hash; com o código, a tela de setup grava o cliente Google sem gastá-lo |
| API → banco | Tokens OAuth, chaves de IA e o secret do cliente OAuth do Google cifrados com AES-GCM; chave de cifra só no ambiente |
| API → factory | Rede interna do compose; factory sem porta pública |
| API → serviços externos | Só HTTPS; respostas da IA validadas antes de usar; nada de segredo em log |
| YouTube → IA (Descoberta) | Títulos de vídeos de terceiros vão à IA só como dados escapados entre tags, nunca nas instruções; a resposta passa por zod com limites; a chave do YouTube vai só na query da chamada e nunca é registrada |
