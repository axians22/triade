# Plano: página e vídeos antes de conectar o YouTube

## Pedido
1. "Language for name ideas" (etapa The channel) vira um select.
2. A página do canal pode ser criada antes de conectar o YouTube.
3. Vídeos podem ser gerados antes de conectar; a postagem espera a conexão.

## Desenho (mapeado por três leitores e atacado por um revisor)
```
niche ──► youtube_channels (linha sem conta: youtube_channel_id/connected_at/expires_at NULL, active=true)
              │ página, produto, cartões, e-book, identidade, voz, vídeos
              │ SCRIPT ─► RENDER ─► RENDERED  (job UPLOAD fica PENDING: a fila não o pega)
              ▼
        OAuth preenche a MESMA linha ──► a fila pega os UPLOADs, privados, até o teto diário
```
- `POST /channels {nicheId, language}` (admin) cria a linha sem conta; só em canal sem linha nenhuma.
- Conectar usa o idioma da linha (o conteúdo já está nele). O idioma só muda sem vídeos e sem e-book.
- Contagens de "já tem conta" ignoram a linha sem conta; reconectar e desconectar nela dão 409.
- Teto diário ou cota: o vídeo volta para RENDERED. Vídeo pronto pode ser cancelado.
- Automação agendada só em canais conectados; **Generate new video** funciona sem conexão.
- Publicar a página sem conta fixa o nome da página. Cartões pagos e produto seguem as mesmas travas.
- Alternativas recusadas: enfileirar o UPLOAD só ao conectar (corrida e backfill); mover página e vídeos para `niches` (muda chaves, rotas e a cifra dos tokens); estado novo de vídeo (migração de enum sem ganho).

## Passos
1. API: migração, canais, fila, estados, upload, automação, árvore, visão geral, nichos, blog. Testes.
2. Painel: select de idioma, "Start without YouTube", estados da linha sem conta, "Waiting for YouTube". Testes.
3. QA local, revisão adversarial, docs (ADR 0027), commit local.

## Riscos
- Vídeos prontos são postados sozinhos (privados) na conta que conectar primeiro.
- Com o app do Google em Testing (7 dias), uma fila grande pode vencer o token e pedir Retry.
- Voz, roteiro e formato são fixados na renderização.
