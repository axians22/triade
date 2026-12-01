# 0010. Configuração e segredos
Status: aceita | Data: 2026-11-29

## Contexto
Chaves de API, tokens e o segredo de cifra não podem ir para o Git nem para o log.

## Opções consideradas
1) `.env` validado com zod na inicialização, como scalex e webgate. 2) Arquivo de configuração versionado.

## Decisão
Variáveis de ambiente validadas com zod ao subir (`DATABASE_URL`, `TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET`, `APP_ORIGINS`, `PUBLIC_URL`, `FACTORY_URL`, `LOCAL_MODE`, `ADMIN_EMAILS`...). **Toda chave de serviço de terceiros (IAs, Pexels, Pixabay) é colocada pelo admin na página de admin**, cifrada no banco. Atualizado em 29/11/2026 a pedido do dono. Atualizado em 30/11/2026 ([ADR 0014](0014-modo-local-e-cliente-google-no-painel.md)): o cliente OAuth do Google (Client ID e Secret) também sai do ambiente e é cadastrado no painel (Settings, ou a tela de setup com o código de instalação); no ambiente ficam só os segredos internos. `.env.example` sem valores; `.env` no `.gitignore`. Mensagens de erro citam a variável, nunca o valor.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: falha cedo e clara. Fica mais difícil: nada.

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/backend/src/config; webgate/src/config/env.schema.ts.
