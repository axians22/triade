# 0010. Configuração e segredos
Status: aceita | Data: 2026-11-29

## Contexto
Chaves de API, tokens e o segredo de cifra não podem ir para o Git nem para o log.

## Opções consideradas
1) `.env` validado com zod na inicialização, como scalex e webgate. 2) Arquivo de configuração versionado.

## Decisão
Variáveis de ambiente validadas com zod ao subir (`DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET`, `APP_ORIGINS`, `FACTORY_URL`...). **Toda chave de serviço de terceiros (IAs, Pexels, Pixabay) é colocada pelo admin na página de admin**, cifrada no banco; no ambiente ficam só as credenciais do Google (o login precisa delas antes de existir admin) e os segredos internos. Atualizado em 29/11/2026 a pedido do dono. `.env.example` sem valores; `.env` no `.gitignore`. Mensagens de erro citam a variável, nunca o valor.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: falha cedo e clara. Fica mais difícil: nada.

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/backend/src/config; webgate/src/config/env.schema.ts.
