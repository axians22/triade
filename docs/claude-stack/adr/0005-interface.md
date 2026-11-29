# 0005. Interface REST e formato de erros
Status: aceita | Data: 2026-11-29

## Contexto
O painel fala com a API; erros precisam de um formato único.

## Opções consideradas
1) REST + JSON com o formato de erro do scalex. 2) GraphQL. 3) tRPC.

## Decisão
REST + JSON sob `/api`, validação de entrada com zod, erros `{ error: <código>, message? }` com o `AppException` + `ErrorCode` do scalex. Mensagens em inglês (ADR 0013).

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: copiar o filtro de erros e os testes do scalex. Fica mais difícil: nenhum tipo compartilhado automático entre api e web (os tipos ficam em `web/src/api/`).

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/backend/src/common/errors.
