# 0023. E-book do produto escrito pela IA, em PDF
Status: aceita | Data: 2026-12-02

## Contexto
A ADR 0021 deixou de fora o e-book escrito pela IA: a página de venda descrevia um arquivo que o dono traria pronto. No mesmo dia o dono decidiu que o Tríade "tem que criar os PDFs também" (o guia e os presentes) e que o pagamento entra numa etapa posterior. Os riscos apontados antes continuam valendo: qualidade do texto de modelos gratuitos, promessa de resultado em tema de dinheiro e saúde, e uma página que descreve um arquivo diferente do entregue.

## Opções consideradas
- **Quem escreve:** uma chamada só para o livro inteiro, ou um roteiro e depois um capítulo por chamada.
- **Como vira PDF:** um pacote (pdfkit, pdf-lib), um navegador dentro da API, a impressão pelo navegador do admin, ou um escritor de PDF próprio.
- **Como chega ao comprador:** rota pública, ou download só para admin.

## Decisão
- **Só idiomas que o PDF desenha:** canais em português, inglês, espanhol e outras línguas do alfabeto latino da Europa ocidental. Nos demais o e-book é recusado, em vez de sair com letras faltando.
- **A IA escreve em partes.** O admin dá uma frase sobre o assunto, o número de capítulos (3 a 12) e notas opcionais. A IA responde o roteiro (título, capítulos, para quem é, presentes, perguntas), depois **um capítulo por chamada**, depois cada presente. Cada resposta é validada e salva antes da próxima; se a IA falhar, o que foi escrito fica e **Continue** retoma dali. Roda em segundo plano, **um livro por vez** (índice único parcial, como o Discovery), porque os limites da IA gratuita são os mesmos dos roteiros de vídeo.
- **Regras fixas em toda chamada:** texto original e educativo; nenhuma promessa de ganho, cura ou resultado; nenhuma indicação de investimento, produto financeiro, remédio ou tratamento; nenhum dado, estudo, citação, depoimento, pessoa ou marca inventados ou reais; nenhuma credencial alegada; nada sobre preço, pagamento ou entrega; os temas proibidos do conteúdo do nicho. O que o admin digitou vai para o modelo só como dado delimitado e escapado. A instrução do capítulo manda refazer as contas dos exemplos.
- **Capítulo pedido em partes nomeadas** (situação, ideia, explicação, exemplo, cuidado, exercício). Pedindo uma lista de parágrafos, os modelos gratuitos devolviam um ou dois blocos longos ou esqueciam o exercício, e o capítulo era recusado. O texto que a IA devolve tem `<` e `>` retirados e é conferido de novo antes de ser salvo.
- **O PDF é montado por um escritor próprio** (`api/src/pdf/pdf-writer.ts`), sem pacote novo: usa as fontes Helvetica que todo leitor de PDF já tem, com codificação Windows-1252. Cobre português, inglês e espanhol; caracteres fora desse alfabeto são trocados ou retirados. Formato A5: capa, sumário com a página de cada capítulo, abertura, capítulos com um exercício, fecho e aviso. Os presentes são uma lista (uma frase por linha) ou uma folha para preencher à mão.
- **Só o texto é guardado** (`channel_ebooks.manuscript`); os arquivos são montados a cada download. O número de páginas é contado do arquivo montado.
- **A página de venda descreve o arquivo real.** **Fill the product from the e-book** preenche capítulos, páginas, presentes e o trecho de amostra (o começo do primeiro capítulo, palavra por palavra) a partir do livro. Preço, link de pagamento e vendedor continuam com o admin.
- **Ninguém vende um texto que ninguém leu.** Enquanto o canal tem um e-book que um admin não aprovou (**I read it: approve for sale**), o produto fica fora da página pública. Um livro novo pede aprovação nova. A aprovação e a exclusão dizem qual livro é (`startedAt`); se ele mudou, são recusadas. **Apagar um livro não aprovado tira o link de pagamento do produto**, para que apagar não coloque no ar o que esperava leitura.
- **O livro diz que foi escrito com apoio de IA**, no aviso final e no aviso legal sugerido para a página.
- **Download só para admin** (`GET /api/channels/:id/ebook/files/:n`, com `Content-Disposition: attachment` e nome vindo do título). Não há rota pública: o arquivo é o que se vende. A entrega ao comprador continua fora do Tríade até o pagamento ser integrado.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- Dá para ter o guia e os presentes em minutos, a partir de uma frase.
- A leitura não é formalidade: no primeiro livro real, um exemplo do capítulo 2 somou R$ 240 onde o certo era R$ 140.
- A qualidade depende do modelo gratuito. As regras ficam no prompt e na leitura do admin; o código garante só texto puro, tamanhos e a estrutura. Por isso a aprovação é obrigatória e o admin responde pelo que publica.
- Um livro gasta de 5 a 15 chamadas de IA e pode parar no limite gratuito; a retomada cobre isso, mas os capítulos podem sair de modelos diferentes.
- Sem fonte embutida, o texto é sempre Helvetica e idiomas fora do alfabeto latino não são atendidos.
- As perguntas do livro não falam de pagamento nem de entrega: essas respostas dependem do serviço de pagamento, que entra depois.
- Substitui, na ADR 0021, a opção 3 recusada e o item "rascunho do produto pela IA" da lista do que ficou de fora.
