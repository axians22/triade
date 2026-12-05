# ADR 0029: Sem login, só uso local

Data: 05/12/2026. Status: aceito.

## Contexto

O dono achou a aplicação complicada e pediu para excluir o que não é preciso
([plano](../plano-2026-12-05-simplificar.md)). Ele é o único usuário e usa a aplicação na própria máquina. O login com
Google, os papéis (user, moderator, admin), as sessões, o código do primeiro admin e o deploy no Coolify existiam para
um uso por várias pessoas que não acontece.

## Decisão

- Não há login, usuários, sessões nem papéis. Quem alcança o painel é o dono dele.
- Por isso a aplicação só roda localmente: a API recusa `NODE_ENV=production` e qualquer `APP_ORIGINS` / `PUBLIC_URL`
  que não seja loopback ou um túnel `https://*.trycloudflare.com` de teste. `docker-compose.prod.yaml` e a seção do
  Coolify saíram.
- Toda requisição precisa trazer no `Host` o loopback ou um host de `APP_ORIGINS` / `PUBLIC_URL`: um site que
  aponte o próprio domínio para 127.0.0.1 (DNS rebinding) não lê nada.
- Toda escrita (POST, PUT, PATCH, DELETE) continua exigindo um `Origin` da lista (`OriginGuard`): um site aberto no
  mesmo navegador não muda nada.
- Sem sessão, o `state` do OAuth do YouTube passa a ficar preso ao navegador que pediu a conexão: um cookie
  `triade_oauth` (HttpOnly, SameSite=Lax, 10 minutos, só no caminho do callback) e o hash dele no `state` assinado. Um
  link de consentimento vazado ou plantado não conecta conta nenhuma. Como o Google devolve o navegador para
  `PUBLIC_URL`, a conexão só começa com o painel aberto nesse endereço (erro `wrong_address` caso contrário).
- A migração `remove_login` apaga `users`, `sessions`, `setup_codes`, as colunas de autoria e `login_session_days`.

## Consequências

- O link de um túnel dá o painel inteiro a quem o tiver (risco já aceito pelo dono para os testes).
- Publicar a aplicação de novo exige voltar a ter login.
- Deixam de valer: [0006](0006-auth.md) (login e sessões), a parte de modo local opcional e de login do
  [0014](0014-modo-local-e-cliente-google-no-painel.md) (o cliente Google no painel continua), e o deploy no Coolify do
  [0012](0012-execucao.md).
