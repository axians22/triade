# Ideia · página de venda no canal · 2026-12-02

Origem: pedido do dono em 02/12/2026: "quero que os canais sejam dessa forma [protocolo-estelar-pt.contentebook.com], pois quero monetizar, mas não vamos conectar com o Hotmart. Monte para mim o mockup primeiro." Depois: usar um exemplo que já temos e o tema da imagem enviada ("8 ideias", guia de riqueza), com outro personagem ou sem personagem.

Mockup: [mockup-2026-12-02-pagina-de-venda.html](mockup-2026-12-02-pagina-de-venda.html) (três vistas: página pública, formulário no painel, notas).

## Problema

Os canais do Tríade só ganham pelo AdSense do YouTube. O caso estudado em 29/11 ([caso-ashtar-funil](../pesquisa/caso-ashtar-funil.md)) mostra que a receita principal desse tipo de canal vem de um e-book barato vendido numa página própria, para onde a descrição do vídeo aponta. Hoje a página pública do canal (`/blog/<canal>`) só lista os vídeos.

## Usuário

- **Dono do Tríade:** cadastra o produto do canal e o link de pagamento.
- **Espectador:** chega pelo link da descrição do vídeo, lê a página no celular e decide comprar.

## Solução escolhida

A página pública do canal ganha uma página de venda de um produto digital, com a mesma ordem de seções da referência: capa com título e botão, para quem é, o que tem dentro, trecho de amostra, como usar, presentes, vídeos do canal, oferta com preço, garantia, perguntas e chamada final. Botão fixo de compra no celular e botões de tamanho da letra.

O botão de compra abre um **link de pagamento externo** cadastrado no canal. O Tríade não processa pagamento.

Exemplo do mockup: canal Energia Instantânea, guia "Riqueza sem sorte: 8 ideias", R$ 24, visual da imagem enviada (papel claro, serifa grande, azul), sem personagem. Textos e números são exemplo; nada vem de livro ou autor real.

## O que não entra (e por quê)

A referência usa técnicas que a pesquisa de 29/11 já tinha bloqueado no Tríade. Ficam de fora por decisão de projeto, não como opção desligada:

| Técnica | Motivo |
|---|---|
| Preço "de R$ 67 por R$ 24" sem venda anterior | propaganda enganosa (CDC, art. 37) |
| Cronômetro de lançamento | urgência falsa |
| Depoimentos não verificáveis | fato inventado |
| Teste de "sinais" (leitura fria) e "Caminho 1 / Caminho 2" | pressão sem informação |
| Pop-up de saída pedindo e-mail | coleta de dado pessoal sem base definida (LGPD); etapa própria |

Também saem os textos voltados a idosos (a pergunta "tenho pouca prática com celular"); os botões de letra ficam só como acessibilidade.

O rodapé identifica quem vende (nome, CPF ou CNPJ, endereço e e-mail), exigência do Decreto 7.962/2013 para venda pela internet; sem esses dados o botão de compra não aparece. Os 7 dias são o direito de arrependimento (CDC, art. 49), contados do recebimento.

No tema de dinheiro, a página leva aviso de conteúdo educativo, sem recomendação de investimento e sem promessa de ganho.

## Premissas (confirmar)

1. Um produto por canal.
2. O dono já tem, ou vai ter, um meio de receber fora do Tríade (link de Pix ou página de pagamento).
3. O PDF é enviado ao comprador por quem recebe o pagamento, não pelo Tríade.
4. O dono escreve ou sobe o e-book; o Tríade monta a página.
5. A página de venda fica no endereço público que o canal já tem, e os vídeos viram uma seção dela.

## Abordagens

| | Abordagem | Esforço | Risco | Fica de fora |
|---|---|---|---|---|
| A | **Página de venda + link de pagamento externo** (recomendada) | M | baixo: sem dinheiro nem dado de comprador no Tríade | entrega automática do PDF |
| B | A + entrega do PDF pelo Tríade depois de um aviso de pagamento | G | médio: exige provedor de pagamento, webhook, guarda de e-mail (LGPD) | geração do e-book |
| C | B + Tríade escreve o e-book a partir do conteúdo do canal | G+ | alto: qualidade do produto, reembolso, direito autoral das fontes | |

Recomendo A: valida se a página vende antes de construir pagamento e entrega.

## Critérios de sucesso

- A página abre em menos de 2 s no celular e o botão de compra leva ao link cadastrado.
- Cliques no botão de compra contados por canal.
- Canal sem produto continua mostrando só os vídeos.

## Riscos

- Produto que não entrega o que a página diz: reembolso e reclamação. A página mostra um trecho real para reduzir isso.
- Tema financeiro: regras do YouTube e da publicidade sobre promessa de ganho.
- Sem Hotmart, nota fiscal, reembolso e suporte ficam por conta do dono.

## Próximos passos

1. Dono aprova ou corrige o mockup e as cinco premissas.
2. `/plano` para a abordagem escolhida.

## Fontes

- https://protocolo-estelar-pt.contentebook.com/ (acesso em 02/12/2026, aberta em navegador local para ler a estrutura das seções).
- [docs/pesquisa/caso-ashtar-funil.md](../pesquisa/caso-ashtar-funil.md), levantamento de 29/11/2026.
