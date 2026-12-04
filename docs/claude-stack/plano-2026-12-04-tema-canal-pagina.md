# Plano: Tema › Canal › Página, com menos telas

Data: 2026-12-04 · Origem: [mockup v3](mockup-2026-12-04-temas-v3.html) sem o nível "assunto", aprovado pelo dono ("Ok, então faça tudo isso, pode codar"). Substitui as fases 2 e 3 de [plano-2026-12-04-temas.md](plano-2026-12-04-temas.md).

## Modelo
```
themes (novo)          Theme        Esporte
 └─ niches.theme_id    Channel      o nicho de hoje: nome, conteúdo, referências (existe sem YouTube)
     └─ youtube_channels             a conexão com o YouTube: uma ativa por canal
         └─ página                   endereço público, nome, produto principal e cartões (offers)
```
O banco e a API continuam chamando o canal de `niche`. `youtube_channels.display_name` (fase 1) deixa de existir: o nome do canal é o do nicho.

## Telas
| Endereço | Tela |
|---|---|
| `/` e `/themes` | árvore tema › canal, com "Needs you" no topo |
| `/themes/new?channel=&step=` | cadastro: 1 Theme · 2 Channel · 3 Content · 4 References · 5 YouTube · 6 Page |
| `/channels/:id` | aba Videos |
| `/channels/:id/page` | aba Sales page |
| `/channels/:id/settings` | aba Settings: nome, tema, YouTube, identidade, conteúdo, referências |
| antigos (`/niches…`, `/themes/:id`, `/channels`, id de conexão do YouTube) | redirecionam |

Menu: Themes, ? e ⚙. Saem a Home, o filtro por país e o passo a passo do Discovery (o cadastro em etapas faz o papel dele).

## Passos
1. **API de temas:** migração; `GET /themes`, `GET /themes/tree?page&pageSize`, `POST/PATCH/DELETE /themes`, `POST /themes/:id/channel-names`; `themeId` no nicho; uma conexão ativa por canal; retorno do Google em `/channels/<id>/settings`; índice público agrupado por tema.
2. **API do cadastro e da página:** `POST /niches/:id/content-draft`; `PUT /channels/:id/offers` (até 6: título, descrição, preço ou vazio = grátis, link https). Cartão pago só com vendedor identificado e canal ativo.
3. **Painel:** menu, árvore, canal em abas, cadastro em etapas, cartões na página, redirecionamentos.
4. **Entrega:** README, ADR 0025, QA no ambiente local, revisão e commit.

## Bordas
- Tema com nome repetido (sem diferenciar maiúsculas): 409. No máximo 100 temas, por isso a lista de nomes para os campos não é paginada.
- Apagar tema não apaga canais: ficam em "No theme".
- A árvore é paginada no servidor por linha (canal, ou tema vazio).
- Falha da IA no rascunho ou nos nomes não apaga o que foi digitado.

## Testes
Integração para cada rota nova (papéis, validação, paginação); painel para árvore, abas, cadastro (retomada e erro), cartões e redirecionamentos.

## Rollback
Reverter os commits. A migração só remove uma coluna criada hoje; o resto é tabela e coluna novas.
