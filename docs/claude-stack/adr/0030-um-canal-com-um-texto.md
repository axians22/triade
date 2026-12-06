# ADR 0030: Um canal com um texto

Data: 05/12/2026. Status: aceito.

## Contexto

O dono achou a aplicação complicada ([plano](../plano-2026-12-05-simplificar.md)). A mesma coisa aparecia em três
partes: o nicho (nome), a conta do YouTube (idioma, tokens, identidade) e o conteúdo em versões, com dez campos.

## Decisão

- Uma tabela `channels`: nome, idioma, `about` (texto livre, até 12.000 caracteres), duração mínima e máxima, a conta
  do YouTube (tokens cifrados e presos ao id da linha), limite diário, identidade e voz.
- O roteiro, o assunto de **Generate new video** e a identidade partem desse texto, entregue à IA como dado, entre
  `<channel>` e com `<` e `&` escapados.
- Cada vídeo guarda uma cópia do texto e da duração no pedido (`channel_about`); mudar o canal não muda o que já foi
  pedido. `theme` virou `topic`.
- Saem as versões do conteúdo, o editor de campos, o rascunho de conteúdo por IA (ADR 0026) e as rotas `/niches`.
  Rotas em `/api/channels`; a conexão do YouTube é `POST /api/channels/:id/connect`.
- Um canal tem uma conta. Conectado, só a mesma conta renova; desconectado, outra pode entrar. O idioma só muda sem
  conta e sem vídeo.

## Migração

`one_channel`, numa transação. Todo nicho vira um canal, também os que não tinham YouTube (o plano previa
descartá-los; preferimos não apagar nada). Com YouTube, o canal mantém o id da linha antiga (os tokens continuam
abrindo). O texto vem do `prompt` da última versão ou, vazio, dos campos dela. Sem linha de YouTube, o idioma vem do
candidato da Descoberta ou fica `en`. Cada vídeo recebe o texto e a duração da versão que usou. O histórico de versões
é apagado: o caminho de volta é o backup feito antes.

## Consequências

- Um texto livre guia o roteiro menos que campos separados.
- Favoritos antigos com o id do nicho de um canal conectado deixam de abrir.
- Deixam de valer o [0020](0020-fluxo-do-painel-nicho-canal-video.md), o [0025](0025-tema-canal-e-pagina-em-menos-telas.md)
  (o que restava) e o [0026](0026-conteudo-do-canal-por-prompt.md).
