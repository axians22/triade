# Design doc · Tríade Fase 1

Data: 29/11/2026 · Contexto completo: [docs/00–08](../) (decisões D1–D13 em [05-plano](../05-plano.md)).

## Problema

Fazer um vídeo faceless à mão leva horas, e as ferramentas que automatizam são pagas ou geram vídeos genéricos que o YouTube desmonetiza. Antes de construir a fábrica inteira (Descoberta, Radar, anti-cópia), é preciso provar a base: que um tema vira um vídeo pronto, sem custo, num canal conectado, com acesso controlado.

## Usuário

- **Admin (o dono):** configura tudo, conecta canais, escreve o norte do nicho.
- **Moderador:** acompanha a fila, aprova ou descarta vídeos, muda formato e voz.

## Exemplo concreto

O admin entra com Google, conecta o canal "Mistérios EN" (nicho *mistérios*, idioma *inglês*), escreve o norte do nicho, digita o tema "The lighthouse keepers who vanished in 1900" e, em até 30 minutos, o vídeo aparece como privado no canal.

## Solução escolhida: fatia vertical fina (abordagem A)

Monorepo novo, com três partes:

| Parte | O que tem na Fase 1 | De onde vem |
|---|---|---|
| `api` (NestJS + Prisma + Postgres) | Login Google, sessão, papéis, código de instalação do 1º admin, Settings, chaves cifradas, provedores de IA gratuitos com reserva, canais do YouTube (OAuth, tokens cifrados, estado e aviso de 7 dias), nichos e norte, vídeos e seus estados, fila de jobs no Postgres, upload privado | Login, papéis, Settings, ai-providers e aes-gcm copiados e adaptados do scalex; o resto novo |
| `web` (React + Vite) | Login, "aguarde acesso", tela do código de instalação, Settings, Usuários, Canais, Norte do nicho, Novo vídeo (tema + como vai ser), Fila de vídeos com estados | Login e estrutura do admin do scalex; telas novas |
| `factory` (Python) | Container do MoneyPrinterTurbo chamado pela API REST dele, com o roteiro já pronto | MoneyPrinterTurbo (MIT), depois do `/verificar-skill` |

Fluxo do vídeo de teste: tema → roteiro pela IA gratuita (seguindo o norte) → MoneyPrinterTurbo (Pexels + Kokoro ou Edge-TTS + legendas) → MP4 → upload privado no canal do nicho + idioma.

## Fora do escopo da Fase 1

- Descoberta de nichos, Radar de outliers, score, webgate.
- Anti-cópia, checagem de similaridade, regras de conteúdo automáticas (o moderador revisa a olho).
- Métricas, aprendizado, alertas de canal faltando por idioma.
- Imagens próprias (Stable Diffusion), modo automático, Shorts cortados do longo.
- Deploy no Coolify (o compose fica pronto; o deploy é do usuário).

## Critérios de sucesso (G1)

1. `docker compose up` sobe api, web, Postgres e MoneyPrinterTurbo na máquina local.
2. O primeiro admin entra com Google e o código de instalação; dá papel de moderador a outra pessoa em Settings.
3. Um canal do YouTube é conectado (nicho + idioma) e o painel mostra quando o token expira.
4. Um tema digitado vira MP4 em **≤ 30 min**, com **custo zero**, e o vídeo chega ao canal como **privado**.
5. Reiniciar a API no meio de um vídeo não perde o estado.
6. Testes automatizados passam (unidade e integração); sem credenciais reais, os provedores externos são dublês.

## Riscos

| Risco | Mitigação |
|---|---|
| Canal anterior encerrado → canais novos proibidos | Confirmar o aviso antes de conectar um canal real |
| Código copiado do scalex traz dependências e regras de vagas | Copiar só os módulos listados e remover o específico do scalex; testes vêm junto |
| Credenciais do Google e chaves gratuitas ainda não existem | Tudo testável com dublês; o teste real fica como pendência até o usuário criar |
| MoneyPrinterTurbo muda a API ou pesa demais na máquina | Fixar a versão; chamar por uma interface própria; medir memória |
| Tokens OAuth e chaves de API vazarem | AES-GCM no banco, segredos só no `.env`, nunca em log |
| Cotas gratuitas (YouTube, IA, Pexels) | Um vídeo de teste por vez; erros de cota viram estado `FALHOU` com motivo |
