# 0014. Modo local sem login e cliente OAuth do Google no painel
Status: aceita | Data: 2026-11-30

## Contexto
O dono quer usar a Tríade na própria máquina sem passar pelo login do Google, e não quer o Client ID/Secret do Google no `.env`: como as chaves das IAs e da Pexels (ADR 0010), o cliente OAuth deve ser cadastrado na página de admin. Em produção continua valendo o login com Google e o primeiro admin sem "quem chegar primeiro" (ADR 0006, D12). O dono também pediu que a conta dele vire admin sozinha ao entrar.

## Opções consideradas
1) Modo local por variável (`LOCAL_MODE`), só em loopback e nunca em produção, com um usuário admin embutido; cliente do Google no banco, cifrado, editado em Settings e, na instalação, na tela de setup com o código de uso único. 2) Manter o Google no `.env` e criar só o modo local. 3) Login por senha local. 4) Tirar o login de vez.

## Decisão
Opção 1.
- **Modo local:** `LOCAL_MODE=true` (padrão `false`; o `docker-compose.yaml` de dev usa `true`, o `docker-compose.prod.yaml` nunca passa a variável). A API recusa subir, citando a variável e nunca o valor, com `LOCAL_MODE=true` e `NODE_ENV=production`, ou com qualquer origem de `APP_ORIGINS` ou o host de `PUBLIC_URL` fora de loopback (127.0.0.1, localhost, ::1). No modo local o guard global não exige sessão: toda requisição é o admin local, uma linha real em `users` (criada no boot e recriada se faltar) para as chaves estrangeiras; a checagem de `Origin` continua valendo para métodos que mudam estado. `/api/auth/config` devolve `localMode: true`, `/api/setup/status` diz que não há setup, o código de instalação não é gerado, o logout não faz nada e o callback do OAuth do YouTube amarra o fluxo ao admin local. O painel pula login, espera e setup, esconde "Sign out" e mostra o selo "Local mode".
- **Cliente Google no banco:** tabela `google_client` (uma linha): Client ID em claro, secret cifrado com AES-256-GCM e `TOKEN_ENCRYPTION_KEY` (mesma cifra das chaves e tokens), só os 4 últimos caracteres aparecem. `GoogleClientService` com cache em memória, limpo a cada gravação; o verificador do login (audience), o OAuth do YouTube e `/api/auth/config` leem dele. Rotas `GET/PUT/DELETE /api/admin/google-client` (`@AdminOnly`, zod, checagem de origem); o `GET` mostra também as origens e o redirect URI a cadastrar no Google Cloud. `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` saem do ambiente; um valor que sobrar no `.env` é ignorado.
- **Instalação em produção:** sem admin e sem cliente Google ninguém consegue entrar, então `POST /api/setup/google { code, clientId, clientSecret }` (`@Public`, só enquanto não há admin, senão 409 `setup_closed`; 5 tentativas por minuto por IP) confere o código de instalação **sem gastá-lo** (403 `setup_code_invalid` se errado). Depois o botão do Google aparece, a pessoa entra e reivindica o mesmo código, como antes.
- **`ADMIN_EMAILS`** (opcional, lista de e-mails): uma conta Google da lista vira admin ao entrar (na criação e a cada login). Sem a lista, vale o código de instalação. No modo local, o admin embutido usa o primeiro e-mail da lista (para ser a mesma conta de um login Google depois), senão `local@triade.local`. Isso revê a opção 2 do ADR 0006, rejeitada antes; o código continua como caminho quando a lista está vazia. O e-mail real do dono fica só no `.env` local e na configuração do Coolify, nunca no Git.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: usar localmente sem configurar nada do Google; trocar o cliente OAuth sem reiniciar a API; nenhum segredo do Google no ambiente. Fica mais difícil: o modo local não tem nenhuma autenticação, então depende das travas de loopback e produção (e de nunca publicar as portas fora de 127.0.0.1); trocar a `TOKEN_ENCRYPTION_KEY` exige digitar o secret do Google de novo; a instalação em produção tem um passo a mais (cliente Google na tela de setup).

## Fontes (URL e data de acesso, se houve pesquisa)
Pedido do dono em 30/11/2026; ADRs 0006, 0007 e 0010.
