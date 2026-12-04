# Plano: Themes, nome do canal, página do canal e cadastro em etapas

Data: 2026-12-04 · Origem: [ideia](ideia-2026-12-04-temas.md) e [mockup](mockup-2026-12-04-temas.html), aprovados pelo dono ("Isso, use o claud stack").
Decisões em aberto, resolvidas pela recomendação e pelo desenho: painel em inglês (**Themes**); "Rapid Motivation Shorts" é o canal e "Energia Instantane_a" a página; a página mostra vários produtos.

## Arquitetura
```
Themes (/themes)            = niches no banco e na API
 └─ Theme (/themes/:id)
     └─ Channel (/channels/:id)        youtube_channels.display_name  (senão o título do YouTube)
         └─ Page (/channels/:id/page)  youtube_channels.page_name     (senão o título do YouTube)
             ├─ produto principal (product, já existe)
             └─ offers[]               youtube_channels.offers  (cartões a mais, novo)
```
Desvio do design doc: o canal **não** passa a existir antes da conexão com o YouTube. O nome escolhido no cadastro fica no tema (a escolha que já existe) e vira o nome do canal quando ele é conectado. Menos mudança, mesmo resultado na tela.

## Fases (cada uma com testes e commit)

### Fase 1: Themes, trilha e nomes
1. Migração: `display_name` e `page_name` (nulos) em `youtube_channels`.
2. API: `PATCH /channels/:id` aceita `displayName` e `pageName` (admin, texto de uma linha sem `< >`, até 100, `null` limpa). `ChannelView` ganha `name`, `displayName`, `pageName`; vídeos e listas usam `name`; a página pública usa `pageName`. Conexão nova de canal usa o nome escolhido no tema para o idioma como `display_name`.
3. Painel: menu e textos "Niches" → "Themes"; rotas `/themes` e `/themes/:id`, com `/niches*` redirecionando; o "theme" de um vídeo passa a "topic"; trilha `Themes › nome [theme] › canal [channel] › página [page]`; nova tela `/channels/:id/page` com endereço público, nome da página e produto.
- Testes: unidade e integração do PATCH, da vista e da página pública; painel: trilha, redirecionamento, tela da página.

### Fase 2: cadastro "New theme" em etapas
`/themes/new` e `/themes/:id/setup?step=`: 1 Theme · 2 Channel (idioma e nome num select, ou outro nome digitado) · 3 Content · 4 References · 5 YouTube · 6 Page (disponível depois de conectar). Cada etapa salva na hora; o tema incompleto mostra "Continue setup".
- API: escolha de nome aceita um nome digitado (`custom: true`, entra na lista); `POST /niches/:id/content-draft` pede à IA um rascunho do conteúdo, que o admin revisa e salva.
- Testes: cada etapa, retomada, erro da IA mantém o que foi digitado.

### Fase 3: vários produtos na página
`offers`: até 6 cartões `{ title, description, price | vazio = grátis, url https }`. `PUT /channels/:id/offers`. Cartão pago só aparece com o vendedor identificado (dados do produto principal) e canal ativo; grátis aparece com canal ativo.
- Testes: validação, regra do vendedor, página pública.

## Revisão
| Seção | Nota | Observação |
|---|---|---|
| Arquitetura | 8 | nomes internos continuam `niche` |
| Bordas | 8 | nomes vazios voltam ao título do YouTube; endereços antigos redirecionam com a busca preservada; retorno do Google continua em `/channels` |
| Listas | 9 | `offers` limitado a 6 por construção |
| Segurança | 9 | admin; texto simples; só links https; nada novo em rota pública além de nomes e cartões |
| Migração e rollback | 9 | só colunas novas; reverter o commit é suficiente |

## Dados reais (depois da fase 1 no ar)
Renomear o tema "Rapid Motivation Shorts" para "Motivation"; no canal, `display_name` = "Rapid Motivation Shorts" e `page_name` = "Energia Instantane_a". Reversível pela própria tela.

## Pronto quando
Suítes, lint e typecheck passam em cada fase; as telas do mockup funcionam no ambiente local.
