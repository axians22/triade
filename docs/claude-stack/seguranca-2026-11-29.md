# Segurança · Tríade Fase 1 · 29–30/11/2026

Revisão estática da Fase 1 (api NestJS, web React + `server.mjs`, compose local e do Coolify, container `factory`), feita junto com a revisão de código ([revisao-2026-11-29.md](revisao-2026-11-29.md)). Achados confirmados por maioria de 3 verificadores céticos; correções com teste que falhava antes, suíte inteira, typecheck e lint verdes.

## 1. Pontos de entrada

| Entrada | Proteção |
|---|---|
| `GET /api/health`, `GET /api/auth/config`, `GET /api/setup/status` | Públicas, só leitura; health não expõe erro do driver (só a classe no log) |
| `POST /api/auth/google`, `POST /api/auth/logout` | Públicas; checagem de `Origin` (APP_ORIGINS) em todo método que muda estado, públicas inclusive; ID token do Google verificado (audience = `GOOGLE_CLIENT_ID`) |
| `POST /api/setup/claim` | Sessão obrigatória + Origin + limite de tentativas; código de uso único, só o hash no banco |
| `GET /api/channels/oauth/callback` | Pública (para cair no painel com o motivo), mas exige `state` assinado (HMAC, 10 min) **e**, desde `721e260`, a sessão do admin que começou o fluxo, ainda admin |
| Demais rotas | Guard global fechado por padrão: sessão válida; `@StaffOnly`/`@AdminOnly` relidos do banco a cada requisição |
| `server.mjs` (web) | Só GET/HEAD fora de `/api`; arquivos só de dentro do build, agora também depois de resolver symlinks (`185686e`); CSP, `X-Frame-Options: DENY`, `nosniff` |
| Worker (fila no Postgres) | Sem entrada HTTP; lê arquivos que a `factory` escreve no volume compartilhado (ver §7) |

## 2. Injeção

- SQL: só Prisma e `$queryRaw` com template (parâmetros ligados); nenhum `$queryRawUnsafe`/`$executeRawUnsafe`.
- Comando: nenhum `child_process`/`eval` no código de produção.
- XSS: React sem `dangerouslySetInnerHTML`; CSP restrita a `self` + Google Identity Services.
- Prompt: o norte e o tema vão para a IA como dados; a saída é validada por zod (`scriptOutputSchema`) antes de ir para a fábrica ou ao YouTube.
- Caminhos: o MP4 informado pela fábrica é validado em RENDER (`resolveVideoFile`) e, desde `c27a855`, de novo em UPLOAD no handle aberto (`openStoredVideo`).

## 3. Validação de entrada

zod em todo body/query/param (`ZodValidationPipe`, `strictObject`), limite de JSON de 256 kB, env validado no boot (`env.schema.ts`). Metadados enviados ao YouTube agora respeitam os limites como o YouTube conta (`1ff013d`): tags com vírgulas e aspas, descrição em bytes UTF-8, título sem partir emoji.

## 4. Autorização

- Papéis user/moderator/admin relidos do banco a cada requisição; `409 last_admin` impede ficar sem admin.
- **Corrigido (`721e260`, baixo):** o `state` do OAuth do YouTube não estava ligado à sessão. Quem abrisse uma URL de consentimento vazada nos 10 minutos podia conectar o próprio canal ao nicho/idioma; um admin rebaixado ainda concluía a conexão. Agora o callback exige a sessão (cookie SameSite=Lax) do mesmo usuário do `state` e relê se ele ainda é admin; senão `reason=session_mismatch`, sem chamar o Google.
- **Rejeitado na verificação:** "limite do código de instalação contornável (chave por sessão e X-Forwarded-For)". O `trust proxy` só aceita proxies privados/loopback, e o código tem entropia suficiente para o limite por IP real.

## 5. Segredos

- Chaves de terceiros (IAs, Pexels, Pixabay) só pela página de admin, cifradas com AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) e AAD por registro; tokens do YouTube idem; nada disso no `.env`.
- O arquivo de chaves da fábrica é escrito pela API antes de cada render e montado só-leitura no container `factory`.
- Logs: erros do Prisma e do driver registrados só por classe/código; respostas 500 genéricas.
- **Corrigido (`0fcdef0`, baixo):** o código de instalação do 1º admin ia para `Logger.log` e sumia com `LOG_LEVEL=warn|error|fatal`, impedindo qualquer um de virar admin. Agora vai direto para o stdout, uma linha, uma vez.
- A URL da sessão de upload do YouTube passou a ser guardada no banco (`c104eb9`) para retomar o envio; ela não aparece em nenhuma resposta da API (as views mapeiam campos explicitamente) e só é reutilizada se for do host `www.googleapis.com`.

## 6. Debug, CORS e cabeçalhos

Sem CORS (o browser fala com uma origem só; o web faz proxy de `/api`), sem Swagger, sem stack para o cliente, `trust proxy` restrito, portas publicadas só em `127.0.0.1` no compose local, cookie HttpOnly + Secure em produção + SameSite=Lax.

## 7. Restrições do ADR 0009 (container `factory`)

| Restrição | Situação |
|---|---|
| 1. Só a API (`main.py`), sem webui Streamlit | ✅ Dockerfile não instala Streamlit e remove `webui/` |
| 2. Fontes oficiais (sem espelhos aliyun/tsinghua) | ✅ no Dockerfile |
| 3. Tag `v1.3.11` com SHA conferido; sem `test/`, `docs/`, `webui/` | ✅ `MPT_COMMIT=3482168e…` conferido no build |
| 4. `app.api_key` = `FACTORY_API_KEY` | ✅ `triade_entry.py` recusa subir com menos de 32 caracteres |
| 5. Nenhuma chave de LLM | ✅ roteiro e termos sempre preenchidos pela Tríade |
| 6. Só Pexels/Pixabay | ✅ lidas do arquivo de chaves a cada chamada |
| 7. Rede interna, sem porta pública, `cap_drop: [ALL]`, `no-new-privileges`, só o volume de vídeos | ✅ no compose (dev: `127.0.0.1:8191`); usuário não root na imagem |
| Execução real | ⚠️ a imagem **nunca foi construída** (download do PyPI falhou); Dockerfile e `triade_entry.py` não rodaram |

**Corrigido (`c27a855`, médio):** a fábrica escreve no volume compartilhado. UPLOAD reabria o MP4 pelo caminho léxico, seguindo symlinks e sem o teto de 256 MB, então um container comprometido podia trocar `final-1.mp4` por um link para um arquivo que só a API lê e fazê-lo ser enviado ao YouTube. Agora UPLOAD resolve o caminho real, exige que fique dentro de `VIDEOS_DIR`, abre com `O_NOFOLLOW`, confere device/inode e tamanho no handle e envia a partir desse handle.

## 8. Outros achados corrigidos que tocam disponibilidade

- `c104eb9` (médio): upload não idempotente; uma falha ao concluir o job reenviava o vídeo (cópia órfã no canal, cota gasta duas vezes).
- `605a08b` (médio): `/api/health` agora informa `factory: up|down|not_configured` (ADR 0012), sem mudar o status HTTP.
- `ebe213f` (baixo): compose com `FACTORY_API_KEY` vazio derrubava a API no boot.

## 9. O que fica (médio/baixo)

- **Médio · fábrica não executada:** construir a imagem (`docker compose build factory`) e rodar uma tarefa real antes de usar em produção; só então as restrições 1–7 ficam verificadas em execução, não só no Dockerfile.
- **Baixo · nonce do `state` não é de uso único:** depois de `721e260`, só a própria sessão do admin pode reaproveitar um `state` nos 10 minutos, e `channel_exists`/`channel_mismatch` limitam o efeito. Aceito para a Fase 1.
- **Baixo · URL da sessão de upload em texto no banco:** permite continuar um upload já autorizado durante cerca de uma semana; quem lê o banco já tem acesso equivalente. Pode ser cifrada como os tokens se o banco sair do mesmo host.
- **Baixo · rede `factory` com saída para a internet:** necessária para Pexels/Edge TTS; sem lista de destinos permitidos.
- **Baixo · dependências Python do MoneyPrinterTurbo** não verificadas (ADR 0009, "não verificado").
