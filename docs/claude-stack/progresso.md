# Progresso · /criar · Tríade Fase 1

Objetivo: Fase 1 da Tríade ([docs/05-plano.md](../05-plano.md)): API NestJS + painel React com login Google, papéis, Settings e conexão de canal copiados/adaptados do scalex; norte do nicho; MoneyPrinterTurbo; um vídeo de teste a partir de um tema digitado, enviado como privado ao YouTube; Docker Compose local e do Coolify.

Board: [BOARD.md](../../BOARD.md) e https://claude.ai/artifact/G658ATuGFnDJs2NKYD86kr (gerado por `python3 visao/board.py`).

## Etapas

| # | Etapa | Situação |
|---|---|---|
| 0 | Setup mínimo | ✅ 29/11/2026 (pasta existente: só acrescentados `docs/claude-stack/` e `BOARD.md`) |
| 1 | Design doc | ✅ aprovado 29/11 ([ideia-2026-11-29-triade-fase1.md](ideia-2026-11-29-triade-fase1.md)) |
| 2 | Decisões de arquitetura (ADRs) | ✅ aprovado 29/11 ([0001–0013](adr/), [arquitetura.md](arquitetura.md)); [0014](adr/0014-modo-local-e-cliente-google-no-painel.md) em 30/11 |
| 3 | Plano | ✅ aprovado 29/11, com dependências e modo construção ([plano-2026-11-29-triade-fase1.md](plano-2026-11-29-triade-fase1.md)) |
| 4 | Implementação | 🟡 4.1–4.19 e 4.21 feitos (30/11); 4.20 parcial: vídeo real pendente (cliente Google e chaves cadastrados no painel) |
| 4.21 | Modo local sem login e cliente Google no painel | ✅ 30/11/2026, a pedido do dono ([ADR 0014](adr/0014-modo-local-e-cliente-google-no-painel.md)): `LOCAL_MODE` (só loopback, nunca produção; padrão `true` no compose de dev), `ADMIN_EMAILS` opcional, cliente OAuth do Google cifrado no banco e editado em Settings (ou na tela de setup com o código); `GOOGLE_CLIENT_ID`/`SECRET` fora do ambiente. Suíte verde: api 341 unit + 141 integração, web 59 |
| 5 | QA | ✅ 30/11 ([qa-2026-11-29.md](qa-2026-11-29.md)): suíte verde (api 319 unit + 119 integração, web 52, factory 5), stack real exercitada em 127.0.0.1; 3 bugs corrigidos (`af05676`, `3f5dae4`, `ee75ec8`); imagem `factory` não construída (rede) |
| 6 | Segurança | ✅ 30/11 ([seguranca-2026-11-29.md](seguranca-2026-11-29.md)): 3 achados corrigidos; pendentes baixos e a execução real da `factory` |
| 7 | Revisão | ✅ 30/11 ([revisao-2026-11-29.md](revisao-2026-11-29.md)): 17 confirmados (todos os altos e médios corrigidos, `c104eb9`..`6ceaec1`), 1 rejeitado |
| 8 | Entrega | ✅ 30/11: tudo em `main`, enviado ao GitHub (`60b2fc5`); pendentes 4.13 e 4.20 (imagem da factory e vídeo real) |

## Fase 2 · iniciada em 30/11/2026

| # | Entrega | Situação |
|---|---|---|
| F2.1 | Descoberta automática de nichos por outliers | ✅ 30/11 ([ADR 0015](adr/0015-descoberta-de-nichos-por-outliers.md)): slot de chave `youtube` (teste de 1 unidade), Settings de Descoberta (sementes, idiomas en/pt/es, corte 3×, janela 30 dias, 3000 unidades por execução, semanal), execução em segundo plano com orçamento de cota e cache de canais de 7 dias, score por semente × idioma, rascunho de norte pela IA gratuita, página Discovery (Run now, progresso, Create niche / Dismiss). Suíte verde: api 360 unit + 151 integração, web 65. Verificado em 127.0.0.1:8180: sem chave a execução termina `FAILED youtube_key_missing`. Falta o dono cadastrar a chave da YouTube Data API |
| F2.2 | Ideias de nome de canal no nicho | ✅ 01/12 ([ADR 0016](adr/0016-ideias-de-nome-de-canal.md)): coluna `niches.channel_name_ideas`, `POST /api/niches/:id/channel-names` (admin), pedido à IA gratuita com o norte como dados escapados, cartão Channel name ideas na página do nicho (uma lista por idioma, com o handle calculado). Suíte verde: api 366 unit + 153 integração, web 70. Verificado em 127.0.0.1:8180 com a Groq: 8 nomes em pt-BR para o nicho Spiritual Short Narratives. A checagem de nome livre no YouTube continua manual |
| F2.3 | Temas automáticos a partir dos outliers | ✅ 01/12 ([ADR 0017](adr/0017-temas-automaticos-a-partir-de-outliers.md)): tabela `video_ideas`, agendador a cada 10 min (`IdeasService`), modos `auto`/`suggest`/`direct` valendo, ritmo semanal, `GET /api/automation`, `POST /api/automation/run`, aceitar/dispensar ideia, cartão Automation na página Videos e outlier de origem no vídeo. Também: voz escolhida em selects (idioma + voz Edge TTS da fábrica). Suíte verde: api 373 unit + 158 integração, web 74. Verificado em 127.0.0.1:8180: no modo `auto` o canal recebeu sozinho um vídeo modelado no outlier de maior razão |
| F2.4 | Identidade do canal | ✅ 01/12 ([ADR 0018](adr/0018-identidade-do-canal.md)): colunas `youtube_channels.identity` e `voice_name`, `POST`/`PUT /api/channels/:id/identity` (admin), voz por canal no `PATCH`, assinatura no fim de todo roteiro e slogan no fim de toda descrição, cartão Identity na página Channels com avatar e banner em PNG. Suíte verde: api 381 unit + 163 integração, web 79. Verificado em 127.0.0.1:8180: identidade criada pela IA para o canal real e os dois PNG baixados (800×800 e 2560×1440) |
| F2.5 | Páginas públicas dos canais (blog) | ✅ 01/12 ([ADR 0019](adr/0019-paginas-publicas-dos-canais.md)): `public_slug` no canal, `youtube_privacy` e `aspect` no vídeo, checagem de visibilidade no YouTube a cada 30 min, rotas `GET /api/public/blog…`, páginas `/blog`, `/blog/<canal>` e `/blog/<canal>/<vídeo>` fora do login, tags de `<head>`, `sitemap.xml` e `robots.txt` no servidor web, cartão Channels na página do nicho e seção Public page em cada canal. Suíte verde: api 384 unit + 166 integração, web 92. Verificado em 127.0.0.1:8180: página do canal real no ar, sem vídeos porque o único enviado ainda está privado no YouTube; a página de post não foi vista com dado real |
| F2.6 | Auditoria e revisão de F2.2 a F2.5 | ✅ 01/12 ([relatório](seguranca-2026-12-01.md)): `/seguranca` e `/revisar` sobre o trabalho do dia. Corrigido: limite de 120 requisições por minuto por IP e cache de 60 s nas rotas públicas, `PUBLIC_URL` fixo no servidor web, endereço `sitemap` reservado, link do outlier montado pelo id, cores validadas no SVG, paginação da página do canal no servidor (24 por página), 404 só quando a API diz 404, vídeo `removed` reconferido uma vez por dia, aviso de checagem em andamento. Aberto: modo local expõe o painel junto com o blog (exige `LOCAL_MODE=false`). Suíte verde: api 388 unit + 167 integração, web 94 |
| F2.7 | Fluxo do painel: nicho › canal › vídeo ([ADR 0020](adr/0020-fluxo-do-painel-nicho-canal-video.md)) | ✅ 02/12: menu Home · Discovery · Niches (Guide e Settings como ícones, Users como aba de Settings), página inicial com "Needs you", página do canal com os vídeos paginados, **Generate new video** e **Delete**, passo a passo de quatro passos que só aparece para quem entra pelo Discovery, "North" chamado de "Content" nas telas. API: `GET /overview`, `GET /videos?channelId=`, `DELETE /videos/:id`, `POST /automation/channels/:id/make`. Passou por `/plano`, `/testar` ([QA](qa-2026-12-02.md)), `/seguranca` ([relatório](seguranca-2026-12-02.md)) e `/revisar`. Aberto: apagar o vídeo também no YouTube (pede novo escopo), lista de outliers na tela do nicho, capturas do Guia. Suíte verde: api 388 unit + 171 integração, web 104 |
| F2.8 | Discovery: filtro por nicho | ✅ 02/12: select **Niche** na lista de candidatos (padrão: todos), filtrado na API (`GET /discovery/candidates?seed=`, sem diferenciar maiúsculas) com as opções vindas de `GET /discovery/seeds`. Revisão por agentes independentes confirmou 7 pontos, todos corrigidos: resposta antiga não substitui a do filtro atual, mensagem própria quando o filtro não acha nada, nichos que só diferem em maiúsculas viram um só. Na página Niches, criar nicho à mão virou um botão. Suíte verde: api 388 unit + 171 integração, web 107 |
| F2.9 | Niches: filtro por país | ✅ 02/12: select **Country** na página Niches (padrão: todos) e a bandeira em cada nicho. O país vem do idioma dos canais do nicho ou, enquanto ele não tem canal, dos candidatos do Discovery que o criaram (`GET /niches` passou a devolver `languages`); `pt` e `pt-BR` são Brasil, `en` Estados Unidos, `es` México, e um idioma com região usa a região. Nicho sem idioma só aparece em "All countries". Revisão por agentes: 4 pontos baixos, todos aplicados. Suíte verde: api 388 unit + 172 integração, web 111 |
| F2.10 | Página de venda no canal | ✅ 02/12: **Product for sale** na página do canal (admin) e a página pública `/blog/<endereço>` como página de venda de um produto digital, no visual do mockup aprovado. Pagamento fora do Tríade (link `https` colado); o produto só vai ao ar com o link e os quatro dados do vendedor; prazo para desistir de no mínimo 7 dias; sem campos para preço riscado, cronômetro, depoimento ou pop-up ([ADR 0021](adr/0021-pagina-de-venda-do-canal.md)). `PUT`/`DELETE /channels/:id/product`, coluna `product`. Revisão por agentes: 14 pontos (5 médios, 9 baixos), todos aplicados. Suíte verde: api 394 unit + 178 integração, web 121 |
| F2.11 | Vídeos de referência em nicho feito à mão | ✅ 02/12: cartão **Reference videos** na página do nicho; uma busca do Discovery com um termo e um idioma, salva já ligada ao nicho ([ADR 0022](adr/0022-videos-de-referencia-para-nicho-feito-a-mao.md)). Conferido de verdade no nicho "Riqueza sem sorte": 10 vídeos, 166 unidades de cota |
| F2.12 | E-book escrito pela IA, em PDF | ✅ 02/12: roteiro, um capítulo por chamada e presentes; PDF por escritor próprio; produto fora do ar até a aprovação ([ADR 0023](adr/0023-ebook-escrito-pela-ia.md)). Primeiro livro real: 12 páginas e 2 presentes. Revisão por agentes: 20 apontamentos (3 altos), todos tratados. Pagamento e entrega ficam para a próxima etapa. Depois, `/seguranca`, `/revisar` ([revisao-2026-12-02](revisao-2026-12-02.md)) e `/entregar`: suíte verde com api 412 unit + 190 integração, web 137 |
| F2.13 | BPMN da aplicação | ✅ 03/12: quatro diagramas BPMN 2.0 (visão geral, nicho e canal, produção de vídeo, e-book e venda) desenhados do código e conferidos por segundo leitor, em [bpmn-2026-12-03](bpmn-2026-12-03/README.md), com oito pontos em aberto que o desenho revelou |
| F2.14 | Escolher o nome do canal num select | ✅ 04/12: cartão **Channel name ideas** com um select por idioma; a escolha fica salva no nicho e aparece em **Connect a channel** ([plano](plano-2026-12-04-escolher-nome-do-canal.md), ADR 0016) |
| F2.15 | Themes, nome do canal e página do canal (fase 1) | ✅ 04/12: **Themes** no lugar de Niches (endereços antigos redirecionam), trilha tema › canal › página, nome do canal e nome da página próprios, página do canal em `/channels/:id/page` ([plano](plano-2026-12-04-temas.md)) |
| F2.16 | Tema › Canal › Página, com menos telas | ✅ 04/12: árvore de temas com os canais, canal em abas (vídeos, página de venda com cartões, ajustes), cadastro em etapas, uma conta do YouTube por canal ([plano](plano-2026-12-04-tema-canal-pagina.md), ADR 0025). Pendente: regravar capturas e clipes do Guia |
| F2.17 | Conteúdo do canal por prompt | ✅ 05/12: um texto livre e **Generate content**; a IA preenche todos os campos, recolhidos em **All fields**; o prompt fica salvo na versão ([plano](plano-2026-12-05-conteudo-por-prompt.md), ADR 0026, [QA](qa-2026-12-05.md)) |
| F2.18 | Página e vídeos antes de conectar o YouTube | ✅ 05/12: **Create the page** e **Start making videos** sem conta; vídeos prontos esperam como **Waiting for YouTube** e são postados, privados, ao conectar; idioma das sugestões de nome virou select ([plano](plano-2026-12-05-antes-de-conectar-o-youtube.md), ADR 0027, [QA](qa-2026-12-05.md)) |
| F2.19 | Assistir ao vídeo no painel | ✅ 05/12: player e **Download the MP4** na página do vídeo, servidos pela própria API só para a equipe, com intervalos de bytes ([QA](qa-2026-12-05.md)) |

## Decisões já tomadas antes do /criar

D1–D13 em [docs/05-plano.md](../05-plano.md): idioma do outlier, nicho por outliers, Settings para automação/formato/IA/voz/admins, TypeScript na web e Python na fábrica, Coolify, sslip.io, GitHub privado, token do YouTube reconectado a cada 7 dias.

## Premissas (confirmadas em 29/11)

1. Fase 1 sem Descoberta, Radar, webgate e anti-cópia.
2. Roteiro do vídeo de teste por IA gratuita, seguindo o norte.
3. Vídeo pelo MoneyPrinterTurbo (container, API REST), voz Kokoro/Edge-TTS, imagens Pexels.
4. Tudo local primeiro; compose do Coolify pronto, deploy pelo usuário.
5. Credenciais do Google e chaves gratuitas criadas pelo usuário; até lá, dublês.
6. Pronto = MP4 em ≤ 30 min, custo zero, publicável, enviado privado.

Abordagem escolhida: **A · fatia vertical fina**.

Decisões da etapa 2: fila no Postgres (0008), MoneyPrinterTurbo por API com roteiro e termos prontos, sem chave de IA (0009), testes como no scalex (0011), aplicação toda em inglês (0013), Prisma 7.10.1 estável (0003).

## Fumaça local (4.20, 30/11)

- Teste de ponta a ponta `api/test/integration/pipeline.int.spec.ts`: admin grava chaves e Settings, cria nicho + norte, conecta canal (Google dublê), moderador pede o vídeo, worker roda SCRIPT (IA dublê), RENDER (MoneyPrinterTurbo dublê) e UPLOAD (YouTube dublê) até `UPLOADED` privado.
- `docker compose up -d db migrate api web` (sem factory): migrations e seed aplicados, api e web saudáveis, `/api/health` ok pelo proxy do web, origem errada recusada (403 `origin_not_allowed`), SPA carregando e chamando `/api/auth/me`, `/api/auth/config` e `/api/setup/status`. Páginas conferidas no Chromium headless em 390 px e 1280 px, claro e escuro: sem erro no console e sem rolagem horizontal. Os dados de teste (usuário e nicho "smoke") foram apagados do banco `triade` depois.
- **Vídeo real de ponta a ponta ainda não feito:** precisa do cliente OAuth do Google do dono cadastrado em Settings › Google sign-in & YouTube (desde 30/11 não vai mais no `.env`; origens e redirect URI cadastrados no Google Cloud), das chaves de uma IA gratuita e da Pexels digitadas em Settings › API keys e da voz Edge TTS (ou um servidor Kokoro). Roteiro no README ("Make the first video").

## Pendências

- F2.1: cadastrar a chave da YouTube Data API v3 (mesmo projeto do Google Cloud) em Settings › API keys › YouTube Data API e rodar Discovery › Run now.
- Sessão aberta em `roadpath`: reabrir em `~/projects/git-repo/triade` antes da Fase 2.
- Texto do aviso do canal anterior (pode impedir canais novos).
- Projeto no Google Cloud (cliente OAuth + YouTube Data API), cadastrado em Settings, e chaves gratuitas (Gemini/Groq, Pexels) em Settings › API keys: necessários para o vídeo de teste de ponta a ponta. Localmente o painel abre sem login (modo local, 30/11).
- 4.13 ✅ 30/11: imagem `triade-factory:dev` construída. A falha anterior era o DNS da rede local, que desviava `files.pythonhosted.org` para um filtro (100.127.127.77, 403); build com `--add-host files.pythonhosted.org:151.101.0.223` (README, seção do build). Container sobe como uid 1000, `/api/v1` recusa sem chave (401) e aceita com ela; `/api/v1/audio` gerou voz Edge TTS (`en-US-AriaNeural`, 6,3 s). Falta o vídeo completo, que precisa da chave da Pexels.
- 4.13: voz Kokoro precisa de um servidor Kokoro (`KOKORO_URL` no container factory). Desde a revisão (30/11) o padrão do Settings é Edge TTS `en-US-AriaNeural`; Kokoro volta a ser opção quando um servidor Kokoro, verificado antes como componente de terceiros (ADR 0009), entrar no compose.
- 4.20: vídeo real de ponta a ponta (G1) depende das credenciais e chaves do dono (ver "Fumaça local").
- Revisão (baixo): nonce do `state` do OAuth do YouTube ainda não é de uso único (o callback já exige a sessão do admin que começou); `upload_session_url` guardada sem cifra.
