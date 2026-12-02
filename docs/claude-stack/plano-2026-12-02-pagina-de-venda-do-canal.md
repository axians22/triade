# Plano · página de venda do canal · 2026-12-02

Origem: [ideia-2026-12-02-pagina-de-venda-do-canal.md](ideia-2026-12-02-pagina-de-venda-do-canal.md) (abordagem A) e o mockup aprovado [mockup-2026-12-02-pagina-de-venda.html](mockup-2026-12-02-pagina-de-venda.html) ("o mockup já estava pronto de como iria ficar, pode começar a desenvolver").

## Objetivo

Cada canal pode ter um **produto à venda**. Com o produto completo, a página pública do canal (`/blog/<endereço>`) vira a página de venda do mockup, com os vídeos como uma seção. Sem produto, ou com ele incompleto, a página continua como é hoje.

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| 1 | O produto fica numa coluna JSON `product` em `youtube_channels`, lida por `parseProduct` | mesmo padrão da identidade (ADR 0018); um produto por canal |
| 2 | `PUT /channels/:id/product` (admin) grava; `DELETE` remove | mesmo padrão de `PUT /channels/:id/identity` |
| 3 | O produto só vai para a página pública quando está **completo**: link de pagamento e os quatro dados do vendedor | sem botão de compra a página de venda não serve; sem identificação do vendedor a venda não pode ir ao ar (Decreto 7.962/2013) |
| 4 | Link de pagamento: só `https://`, aberto em outra aba com `rel="noopener noreferrer nofollow"` | o Tríade não processa pagamento; o link é texto de admin, mas é validado na API e de novo na tela |
| 5 | Prazo de desistência: mínimo 7 dias | direito de arrependimento (CDC, art. 49) |
| 6 | Não existem campos para preço riscado, cronômetro, depoimento ou pop-up | não dá para ligar por engano |
| 7 | Todo texto é texto puro (sem `<` nem `>`), com limites de tamanho e de itens | a página só renderiza texto |
| 8 | Visual fixo do mockup (papel claro, serifa, azul), não as cores do canal | foi o visual aprovado |
| 9 | Textos fixos da página (rótulos das seções) em português, inglês e espanhol, pelo idioma do canal | mesma regra das páginas públicas (ADR 0019) |
| 10 | A página 2 em diante dos vídeos (`?page=2`) mostra só os vídeos | não repetir a venda a cada página |
| 11 | O produto é lido a cada pedido, fora do cache de 1 minuto dos vídeos, e a resposta da página do canal sai com `Cache-Control: no-cache` | salvar ou remover vale na próxima visita |
| 12 | Canal desconectado deixa de vender (a página pública dele continua, só com os vídeos) | o painel não mostra o produto de um canal desconectado, então ninguém conseguiria tirá-lo do ar |
| 13 | Vendedor: nome com 3 letras ou mais, CPF (11 dígitos) ou CNPJ (14), endereço com 10 ou mais | um caractere em cada campo não identifica ninguém |
| 14 | A página não afirma "pagamento único", "sem mensalidade" nem em que aparelho abre | o Tríade não sabe como o link de pagamento cobra nem o que o arquivo é |

## Arquitetura

```
 painel (admin)                               api                           banco
 /channels/:id                                                              youtube_channels
   ChannelProduct (form) ── PUT/DELETE /channels/:id/product ─► ChannelsService ─► product JSON
                          ◄─ ChannelView { product, productMissing }

 público
 /blog/:slug  BlogChannelPage ── GET /public/blog/:slug ─► BlogService
     product? ─ sim ─► SalesPage (+ vídeos)                 └ publicProduct(row): null se incompleto
              └ não ─► página atual
```

## Formato do produto

`title`, `kicker` ("8 ideias"), `headline`, `subtitle`, `format` ("Guia prático em PDF"), `pages` (opcional), `price` (texto), `withdrawalDays` (7 a 90), `paymentUrl` (https ou nulo), `fitYes[]`, `fitNo[]`, `chapters[]` (1 a 12: título e resumo), `sample` (título e texto, ou nulo), `plan[]` (rótulo, título, texto), `gifts[]`, `faq[]`, `closing`, `legalNotice`, `seller { name, taxId, address, email }`.

Completo = `paymentUrl` + os quatro campos de `seller`.

## Passos

1. **API**
   - Migração `channel_product`: `ALTER TABLE youtube_channels ADD COLUMN product JSONB`.
   - `api/src/channels/channel-product.ts`: `productSchema`, `parseProduct`, `productMissing`, `publicProduct`. Testes de unidade.
   - `ChannelsService.saveProduct` / `removeProduct`; `ChannelView.product` e `productMissing`.
   - `BlogService.channel` devolve `product` (nulo quando incompleto).
   - Testes de integração: papéis (admin grava, moderador não), validação (http recusado, `<` recusado, prazo menor que 7), página pública com e sem produto completo, remoção.
2. **Web**
   - `pages/blog/SalesPage.tsx` + `sales.css` (visual do mockup, escopo `.sp`), `sales-text.ts` (pt, en, es).
   - `BlogChannelPage`: usa `SalesPage` quando há produto e a página é a 1.
   - `pages/channels/ChannelProduct.tsx`: formulário do mockup (listas como "um por linha: a | b"), aviso do que falta, remover. Entra no `ChannelRow`.
   - Testes: página de venda (seções, link de compra, rodapé do vendedor, sem produto), formulário (grava o corpo certo, mostra o que falta, remove), conversão das listas.
3. **Docs**: ADR 0021, `progresso.md`, README.

## Casos de borda

- Produto salvo sem link ou sem vendedor: fica guardado, o painel lista o que falta e a página pública não muda.
- Canal sem página pública: o painel avisa que falta publicar a página.
- JSON antigo ou inválido na coluna: `parseProduct` devolve nulo, a página pública segue sem produto.
- Link `javascript:` ou `http:`: recusado na API; a tela também só cria o link se começar por `https://`.
- Canal sem vídeos públicos: a seção de vídeos some da página de venda.
- Listas: capítulos, presentes e perguntas têm limite fixo pequeno (12, 4, 12) por serem conteúdo de uma página, não uma listagem; os vídeos seguem paginados no servidor.

## Fora do escopo

- Pagamento, entrega do PDF e reembolso dentro do Tríade.
- Rascunho do produto escrito pela IA (o botão "Write a draft" do mockup): o trecho de amostra precisa ser copiado do PDF real, e a IA não tem o PDF.
- Contagem de cliques no botão de compra.
- Upload da capa: a capa é desenhada a partir do título.

## Pronto quando

Lint, typecheck e testes da API e do web passam; a página conferida no navegador contra o mockup, no computador e no celular.
