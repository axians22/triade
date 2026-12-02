# 0019. Páginas públicas dos canais (blog)
Status: aceita | Data: 2026-12-01

## Contexto
O dono quer gerenciar os canais dentro do nicho e dar a cada canal uma página tipo blog, aberta para fora, com a identidade do canal e os vídeos postados, para monetizar nela. Até aqui tudo no painel exigia login e nada era feito para visitante ou buscador.

## Opções consideradas
1) Páginas públicas dentro do próprio painel (`/blog`), lidas de rotas públicas da API, com as tags de `<head>` montadas pelo servidor web. 2) Site separado, gerado estático a cada vídeo. 3) Usar só a página do canal no YouTube.

## Decisão
Opção 1.
- **Estrutura:** `/blog` (canais públicos, agrupados por nicho), `/blog/<endereço>` (identidade do canal e vídeos) e `/blog/<endereço>/<id do vídeo>` (player do YouTube, a narração como texto do post, tags e mais vídeos do canal).
- **O que é público:** um canal só entra quando o admin lhe dá um endereço (`youtube_channels.public_slug`, único); tirar o endereço tira a página do ar. Dos vídeos, só os que estão **públicos no YouTube**: o upload continua privado (ADR 0007) e a página não pode mostrar player de vídeo privado.
- **Como se sabe que está público:** `PublicationService` lê `videos.list?part=status` com o token do próprio canal (escopo `youtube.readonly`, 1 unidade por 50 vídeos) a cada 30 minutos e no botão **Check YouTube now**, e grava `videos.youtube_privacy` (`public`, `unlisted`, `private`, `removed`). Falha do YouTube ou do token mantém o que já se sabia.
- **Rotas:** `GET /api/public/blog`, `/sitemap`, `/:slug`, `/:slug/:videoId` (`@Public()`, só leitura, cache de 2 minutos); `POST /api/blog/sync` (admin); `PATCH /api/channels/:id` aceita `publicSlug`. As respostas públicas levam só nome, idioma, slogan, texto "Sobre", cores, id do canal no YouTube e, por vídeo, título, descrição, narração, tags e data. Nada de token, norte, briefing do tema, outlier de origem ou ids internos.
- **Limites:** a página do canal é paginada no servidor (24 vídeos por página, `?page=`); cada IP tem 120 requisições por minuto nas rotas públicas (429 além disso) e as listas de vídeos são reaproveitadas por 60 s. O canal é conferido a cada pedido, então tirar a página do ar vale na hora.
- **Para buscador e prévia de link:** o servidor web (`web/server/server.mjs`) lê a API e põe em `index.html` o título, a descrição, o endereço canônico, Open Graph e, no post, `VideoObject` (schema.org); responde 404 para endereço que não existe; serve `sitemap.xml` e um `robots.txt` que libera só `/blog`. Com `PUBLIC_URL` definido, os endereços saem dele e não do cabeçalho `Host`. O CSP passa a aceitar o player `youtube-nocookie.com`.
- **Idioma e visual:** as páginas falam o idioma do canal (pt, es, inglês nos demais) e usam as cores, o avatar e o slogan da identidade (ADR 0018). O painel segue em inglês (ADR 0013).
- **Gestão:** a página do nicho ganhou o cartão **Channels**, com as mesmas linhas da página Channels (token, identidade, voz e página pública).
- **Fora do login:** `/blog` fica fora do `AuthGate` e não consulta `/api/auth/me`.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: cada canal tem um endereço próprio, indexável, que se atualiza sozinho quando um vídeo vira público. Fica mais difícil: o conteúdo é renderizado no navegador (só o `<head>` vem pronto); anúncios (AdSense e afins) ainda pedem domínio próprio, abrir o CSP para os scripts do anunciante e páginas de privacidade e contato; **em modo local o painel inteiro fica aberto junto com o blog**, então expor para fora exige `LOCAL_MODE=false` com login Google; a página só mostra vídeo depois do clique manual de publicar no YouTube Studio.

## Fontes (URL e data de acesso, se houve pesquisa)
Pedido do dono em 01/12/2026; ADRs 0006, 0007, 0013, 0017 e 0018; YouTube Data API `videos.list` (custo de 1 unidade); schema.org `VideoObject`; protocolo de sitemaps (sitemaps.org).
