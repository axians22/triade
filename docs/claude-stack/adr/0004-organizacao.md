# 0004. Organização do código
Status: aceita | Data: 2026-11-29

## Contexto
Precisamos de um lugar claro para cada regra, e de reaproveitar os módulos do scalex.

## Opções consideradas
1) Um módulo NestJS por domínio, regra de negócio em funções puras. 2) Camadas genéricas (controllers/, services/, repositories/).

## Decisão
Um módulo por domínio em `api/src/`: `auth`, `users`, `settings`, `ai`, `channels`, `niches`, `videos`, `jobs`, `youtube`, `factory`, `health`. Regras de negócio (transições de estado, roteamento nicho+idioma, validação do norte) em arquivos `*.domain.ts` sem dependência de Nest, testados em unidade. Integrações externas atrás de interfaces (`LlmProvider`, `VideoFactory`, `YoutubePublisher`) para trocar por dublês nos testes.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: testar regras sem banco; trocar provedores. Fica mais difícil: mais arquivos por funcionalidade.

## Fontes (URL e data de acesso, se houve pesquisa)
Padrão do scalex (backend/src/*/*.domain.ts).
