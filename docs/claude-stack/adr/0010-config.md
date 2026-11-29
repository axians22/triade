# 0010. Configuração e segredos
Status: aceita | Data: 2026-11-29

## Contexto
Chaves de API, tokens e o segredo de cifra não podem ir para o Git nem para o log.

## Opções consideradas
1) `.env` validado com zod na inicialização, como scalex e webgate. 2) Arquivo de configuração versionado.

## Decisão
Variáveis de ambiente validadas com zod ao subir (`DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET`, `PEXELS_API_KEY`, `FACTORY_URL`...). Chaves das IAs ficam em Settings, cifradas no banco. `.env.example` sem valores; `.env` no `.gitignore`. Mensagens de erro citam a variável, nunca o valor.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: falha cedo e clara. Fica mais difícil: nada.

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/backend/src/config; webgate/src/config/env.schema.ts.
