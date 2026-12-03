# 0021. Página de venda no canal: um produto digital, pago fora do Tríade
Status: aceita | Data: 2026-12-02

## Contexto
Os canais só rendem pelo AdSense. O caso estudado em 29/11 ([caso-ashtar-funil](../../pesquisa/caso-ashtar-funil.md)) mostra canais que ganham vendendo um e-book barato numa página própria, para onde a descrição do vídeo aponta. O dono pediu que os canais do Tríade tenham uma página assim, sem conectar com a Hotmart, e aprovou o mockup `mockup-2026-12-02-pagina-de-venda.html`. A mesma pesquisa já tinha bloqueado no Tríade as técnicas manipulativas daquela página.

## Opções consideradas
1) Página de venda com link de pagamento externo. 2) A mesma página, com pagamento e entrega do arquivo dentro do Tríade. 3) A opção 2 mais o e-book escrito pela IA.

## Decisão
Opção 1.
- **Um produto por canal**, descrito por um admin em **Product for sale**, na página do canal. Fica na coluna JSON `youtube_channels.product`, lida por `parseProduct` (mesmo padrão da identidade, ADR 0018). `PUT /api/channels/:id/product` grava e `DELETE` remove.
- **A página pública `/blog/<endereço>` vira a página de venda** quando o produto está completo: capa, para quem é, o que tem dentro, um trecho, como usar, presentes, os vídeos do canal, a oferta com o preço, o prazo para desistir, perguntas e o rodapé com quem vende. As páginas seguintes dos vídeos (`?page=2`) e as páginas de cada vídeo continuam como eram.
- **Completo = link de pagamento + nome, CPF ou CNPJ (11 ou 14 dígitos), endereço e e-mail do vendedor.** Sem isso o produto fica guardado, o painel diz o que falta e a página pública não muda. A identificação de quem vende é exigência para venda pela internet (Decreto 7.962/2013).
- **O Tríade não recebe pagamento.** O botão de compra abre, em outra aba, o link que o admin colou. Só `https://` é aceito, na API e de novo na tela.
- **Prazo para desistir de no mínimo 7 dias**, contado do recebimento e sem pedir motivo: é o direito de arrependimento (CDC, art. 49), não um bônus.
- **Não existem campos** para preço riscado, cronômetro, depoimento, pop-up de saída ou captura de e-mail. O que a página de referência faz para pressionar o visitante não pode ser ligado por engano.
- **Visual fixo** (papel claro, serifa grande, um azul), igual em tema claro e escuro, e não as cores do canal. Os rótulos da página saem no idioma do canal (português, inglês ou espanhol); o que o produto diz vem do painel.
- **Botões de tamanho da letra** no topo, como recurso de acessibilidade.
- O produto é lido a cada pedido, fora do cache de um minuto dos vídeos, e o navegador não guarda a resposta da página do canal: salvar ou remover vale na próxima visita.
- **Canal desconectado deixa de vender.** A página pública dele continua, só com os vídeos.
- **A página só afirma o que o Tríade sabe.** Ela não diz "pagamento único", "sem mensalidade" nem em que aparelho o arquivo abre: isso depende do link de pagamento e do arquivo, que estão fora do Tríade. Quem quiser dizer, escreve nas perguntas.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- Dá para testar se um canal vende sem construir pagamento, entrega e guarda de dados de comprador.
- Entrega do arquivo, reembolso, nota fiscal e suporte ficam por conta de quem vende, fora do Tríade. A página só promete o que isso permite: diz que o pagamento abre em outra página e que o reembolso é pedido pelo e-mail do vendedor.
- O texto do produto é responsabilidade do admin. A API só garante texto puro, tamanhos e o link `https`; ela não impede uma promessa de ganho escrita à mão. As dicas do formulário pedem para descrever o conteúdo e copiar o trecho do arquivo real.
- Não há contagem de cliques nem de vendas: saber quanto vendeu depende do serviço de pagamento.
- Ficou de fora: rascunho do produto pela IA, upload de capa, mais de um produto por canal. *(Atualizado em 02/12/2026: o e-book e os presentes passaram a ser escritos pela IA e montados em PDF pelo Tríade, [ADR 0023](0023-ebook-escrito-pela-ia.md).)*
