# 0001. Monorepo com api, web e factory
Status: aceita | Data: 2026-11-29

## Contexto
A Tríade tem uma aplicação web (painel + API) e uma fábrica de vídeo em Python (MoneyPrinterTurbo). D6 fixou TypeScript na web e Python na fábrica.

## Opções consideradas
1) Um repositório com `api/`, `web/`, `factory/`. 2) Repositórios separados. 3) Tudo em Python.

## Decisão
Monorepo `axians22/triade` com `api/` (NestJS), `web/` (React) e `factory/` (container do MoneyPrinterTurbo e scripts Python). As partes conversam por HTTP. A documentação de produto fica em `docs/`.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: um commit muda API e tela juntas; um compose sobe tudo. Fica mais difícil: dois ecossistemas (npm e Python) no mesmo repositório.

## Fontes (URL e data de acesso, se houve pesquisa)
Decisão D6 em docs/05-plano.md.
