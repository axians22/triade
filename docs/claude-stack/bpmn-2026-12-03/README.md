# BPMN da aplicação · 2026-12-03

Como o Tríade funciona hoje, desenhado a partir do código (commit `a2fbedb`). Para ver tudo, abra `index.html` no navegador. Os arquivos `.bpmn` (BPMN 2.0) são para editar num modelador como o bpmn.io ou o Camunda Modeler; não foram testados num deles.

| Diagrama | Arquivo |
|---|---|
| 1. Visão geral: do nicho à venda | `1-visao-geral.bpmn` / `.svg` |
| 2. Nicho e canal | `2-nicho-e-canal.bpmn` / `.svg` |
| 3. Produção de um vídeo | `3-producao-de-video.bpmn` / `.svg` |
| 4. E-book e venda | `4-ebook-e-venda.bpmn` / `.svg` |

Fora dos diagramas: entrada com Google, papéis de usuário, primeiro administrador e telas de configuração. Os diagramas simplificam detalhes (limites de taxa, mensagens de erro, retomada depois de reinício).

## Pontos que o desenho revelou

Cada um foi conferido no código por um segundo leitor.

| # | Situação hoje | Menor correção possível |
|---|---|---|
| 1 | O link da página de venda não entra na descrição dos vídeos. | Acrescentar o endereço da página à descrição quando o canal tem produto à venda. |
| 2 | O formato "Long with supporting Shorts" (o padrão) não faz Shorts: sai só o vídeo longo, deitado. | Tirar a opção até os Shorts existirem. |
| 3 | Começar um e-book novo tira do ar uma página de venda que já estava funcionando, sem avisar disso. | Avisar na confirmação, ou manter o livro aprovado à venda até o novo ser aprovado. |
| 4 | Envio adiado por cota deixa o vídeo "Uploading" até depois da meia-noite do Pacífico: não dá para cancelar nem apagar, e o canal não gera outro tema automático. | Permitir cancelar quando o envio está só esperando. |
| 5 | Vídeo que falhou não aparece em "Needs you" na Home. | Listar as falhas ali. |
| 6 | Canal desconectado mantém a página pública, e o painel esconde o botão de tirá-la do ar (é preciso reconectar antes). | Mostrar o botão também no canal desconectado. |
| 7 | Os vídeos de um candidato dispensado continuam servindo de referência quando outro candidato com o mesmo termo e idioma está ligado a um nicho. | Ignorar candidatos dispensados nessa seleção. |
| 8 | As configurações de "Radar" são salvas, mas nada as usa (a aba diz que são de uma fase futura). | Esconder a aba. |
