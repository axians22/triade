# 0026. Conteúdo do canal escrito a partir de um prompt
Status: aceita | Data: 2026-12-05

## Contexto
A etapa Content tinha nove campos de texto e o rascunho da IA só recebia o nome, o tema e o idioma. O dono pediu um prompt, com todos os campos atuais por trás.

## Opções consideradas
1) Prompt que a IA transforma nos campos atuais. 2) Guardar só o prompt e mandá-lo ao gerador de roteiro.

## Decisão
Opção 1. O admin descreve o canal em texto livre; a IA preenche todos os campos, que ficam recolhidos para ajuste. O prompt é gravado em cada versão (`niche_norths.prompt`). A IA escreve os campos no idioma do prompt.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- Cadastrar um canal vira escrever um parágrafo; roteiro, ideias e identidade não mudam.
- Gerar de novo substitui ajustes feitos à mão.
- Campos ajustados à mão podem deixar de bater com o prompt guardado.
