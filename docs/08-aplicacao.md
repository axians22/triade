# 08 · Aplicação: login, papéis, canais e norte

O que a aplicação tem por dentro, além da fábrica ([03](03-pipeline.md)). A base de login, papéis e conexão de contas vem **pronta do scalex** (`~/projects/git-repo/scalex`), que já resolve os mesmos problemas.

## 1. Stack: TypeScript na web, Python na fábrica

Decisão D6: usar a melhor linguagem para cada parte, e não uma só para tudo.

| Parte | Linguagem | Por que é a melhor aqui |
|---|---|---|
| Aplicação web (API, painel, login, papéis, canais, fila, alertas) | **TypeScript** | Um tipo só do banco à tela (Prisma → NestJS → React); bibliotecas oficiais do Google (`google-auth-library`, `googleapis` para YouTube Data e Analytics); e o scalex já tem login, papéis, OAuth e tokens cifrados prontos e testados nessa stack |
| Fábrica (Descoberta, Radar, produção) | **Python** | MoneyPrinterTurbo, youtube-niche-finder e last30days são em Python; reescrever em outra linguagem seria trabalho sem ganho |

As duas partes conversam por HTTP, cada uma no seu container. Alternativas descartadas: **Python para tudo** (FastAPI + painel) perderia o que já existe pronto no scalex; **TypeScript para tudo** obrigaria a reescrever as ferramentas da fábrica.

A aplicação web usa a stack do scalex:

| Camada | Escolha | De onde vem |
|---|---|---|
| API | NestJS 12 + TypeScript | scalex `backend/` |
| Banco | PostgreSQL + Prisma 7 | scalex `backend/prisma/` |
| Painel | React 19 + Vite | scalex `frontend/` |
| Contas conectadas (YouTube) | Serviço separado no molde do **socialgate**: tokens cifrados, consentimento OAuth, envio assíncrono com repetição e limite diário | scalex `socialgate/` |
| Fábrica | Python, em containers próprios: Radar (niche-finder + last30days) e MoneyPrinterTurbo | [02-ferramentas](02-ferramentas.md) |

A API chama a fábrica por HTTP. Isso substitui a escolha anterior de FastAPI para o painel (decisão D6 em [05-plano](05-plano.md)).

## 1.1 webgate (serviço separado, compartilhado)

O **webgate** saiu do scalex e virou uma aplicação própria (`axians22/webgate`, NestJS, sem banco), no ar uma vez só no Coolify e usada por várias aplicações. A Tríade **não copia** o código: chama o webgate por HTTPS com `WEBGATE_URL` e `WEBGATE_API_KEY`, a mesma chave que as outras aplicações usam.

| Uso na Tríade | Como |
|---|---|
| **Economizar a cota da YouTube API** | Na Descoberta e no Radar, a busca de vídeos e canais passa pelo SearXNG (motor YouTube) em vez do `search.list`, que custa 100 unidades por busca. A API do YouTube fica só para `videos.list` e `channels.list` (1 unidade por até 50 itens) e para os uploads [V]. Isso multiplica quantos nichos e canais dá para medir por dia [C] |
| **Fontes do roteiro** | As IAs gratuitas não pesquisam na web. O webgate busca e lê as páginas; o Roteiro só usa afirmações com fonte |
| **Tendências** | Complementa o last30days com buscas na web por período (`timeRange`) |

> O limite de 60 pedidos por minuto é da chave, e a chave é compartilhada com o scalex. A Descoberta busca muito, então ela faz fila e espaça os pedidos. Se o limite apertar, o webgate aceita uma segunda chave só para a Tríade (separadas por vírgula em `WEBGATE_API_KEYS`), com limite próprio.

## 2. Login com Google (copiado do scalex)

Mesmo fluxo do scalex: botão "Entrar com Google" (Google Identity Services), a API verifica o ID token com `google-auth-library`, cria a sessão num cookie e devolve o usuário com o papel.

| O que copiar do scalex | Arquivos |
|---|---|
| Verificação do token do Google | `backend/src/auth/google-verifier.ts` |
| Sessão e cookie | `backend/src/auth/session.service.ts`, `session-cookie.ts`, `cookies.ts` |
| Guarda de rotas e papéis | `backend/src/auth/auth.guard.ts`, `decorators.ts` (`@AdminOnly`, `@StaffOnly`, `@Public`), `access-policy.ts` |
| Rotas de login | `backend/src/auth/auth.controller.ts`, `auth.module.ts`, `auth.types.ts` |
| Admin de usuários | `backend/src/admin/admin-users.controller.ts`, `admin-users.service.ts` |
| Modelo de usuário e papéis | `enum UserRole { user, moderator, admin }` e o modelo `User` do `schema.prisma` |
| Tela de login | `frontend/src/auth/` (`AuthContext`, `GoogleSignIn`, `SignInModal`) |
| Configuração | `GOOGLE_CLIENT_ID` e `ADMIN_EMAILS` do `.env.example` |
| Cifra dos tokens | `socialgate/src/common/crypto/aes-gcm.ts` |

**Ao copiar:**
- Levar junto os testes (`*.spec.ts`).
- Tirar o que é do scalex: Microsoft, GitHub e LinkedIn (`auth/oauth/`), marca, textos e regras de vagas.
- Nada de `.env` real nem segredos.
- Criar um **Client ID novo** no Google Cloud para a Tríade; não reaproveitar o do scalex.

## 3. Papéis

O scalex já tem os três papéis; a Tríade usa assim:

| Pode | Admin | Moderador | Usuário |
|---|---|---|---|
| Entrar com Google | ✅ | ✅ | ✅ |
| Ver a fila de vídeos e os estados | ✅ | ✅ | — |
| Escolher tema entre os sugeridos | ✅ | ✅ | — |
| Aprovar ou descartar roteiro e vídeo (com motivo) | ✅ | ✅ | — |
| Seguir um nicho da Descoberta e editar o **norte** | ✅ | — | — |
| Ver alertas de canal faltando | ✅ | ✅ | — |
| Conectar ou desconectar canais do YouTube | ✅ | — | — |
| Settings: grau de automação e ritmo | ✅ | — | — |
| Settings: formato e duração do vídeo | ✅ | ✅ | — |
| Settings: IA do roteiro, chaves e Radar | ✅ | — | — |
| Dar ou tirar papel de outra pessoa | ✅ | — | — |

**Primeiro admin (D12):** no scalex o admin vem da variável `ADMIN_EMAILS`. Na Tríade os admins ficam em **Settings**. Para o primeiro acesso, o servidor gera um **código de instalação de uso único** e mostra no log do container (visível no Coolify). Quem entra com Google e digita esse código vira admin, e o código deixa de valer. Sem isso, qualquer pessoa que abrisse o endereço primeiro viraria admin. Depois, admins e moderadores são dados e tirados em Settings › Usuários.

Usuário comum não vê nada além de "aguarde acesso".

**Páginas do admin:** Visão geral (com os alertas) · Descoberta de nichos · Fila de vídeos · Canais · Norte do nicho · Radar (outliers e temas) · Métricas · Usuários · Settings ([§7](#7-settings)).

## 4. Canais do YouTube

### 4.1 O que a API do YouTube permite

| Quer | Dá? | Como |
|---|---|---|
| Criar uma conta Google ou um canal novo pela aplicação | ❌ | Não existe API para isso [V]. Você cria o canal no YouTube (pode ser uma conta de marca, várias por conta Google) |
| Conectar um canal existente | ✅ | OAuth: o admin clica em "Conectar canal", o Google pergunta qual canal e pede permissão |
| Enviar vídeos | ✅ como privado | Escopo `youtube.upload`; projeto sem auditoria só envia privado [V] |
| Ler métricas | ✅ | Escopos `youtube.readonly` e `yt-analytics.readonly` |
| Publicar (tornar público) | Só no YouTube Studio enquanto o projeto não for auditado | O moderador precisa ter acesso ao canal no Studio (permissão de gerente ou editor) |

### 4.2 Conectar um canal

```mermaid
sequenceDiagram
  autonumber
  actor A as Admin
  participant P as Painel
  participant API as API Tríade
  participant G as Google OAuth
  participant Y as YouTube API

  A->>P: Canais › Conectar canal
  P->>API: pedir URL de consentimento
  API-->>P: URL com state assinado
  P->>G: abre consentimento
  A->>G: escolhe o canal e autoriza
  G->>API: callback com code + state
  API->>API: confere o state
  API->>G: troca code por tokens
  API->>Y: channels.list(mine) — nome e id do canal
  API->>API: guarda tokens cifrados (AES-GCM)
  API-->>P: canal conectado
  A->>P: escrever o norte do canal
```

Cada canal guarda: id do YouTube, nome, **nicho**, **idioma**, estado do token (conectado, expira em breve, expirado, erro — como as contas do socialgate), limite diário de envios e a lista de variações. Na conexão o admin escolhe o nicho e o idioma do canal; só pode haver **um canal por nicho + idioma**.

> ⚠️ **Token de 7 dias.** Enquanto o app OAuth do Google estiver em modo "Teste", os tokens de atualização com escopos sensíveis como `youtube.upload` **expiram em 7 dias** [V]. Ou o admin reconecta toda semana (o painel avisa, como o socialgate faz), ou o app passa pela verificação do Google. A verificação é gratuita, mas exige política de privacidade e domínio próprio.

### 4.3 Vários canais: um por nicho e idioma

```
Nicho "mistérios"  (um norte)
 ├── canal EN  ← outliers em inglês
 ├── canal ES  ← outliers em espanhol
 └── canal PT  ← outliers em português
```

O norte é do **nicho** e vale para todos os idiomas; o Roteiro escreve no idioma do canal. Quando o Radar acha um outlier num idioma sem canal, o painel mostra o alerta "**criar canal**" com o nicho, o idioma e quantos candidatos estão esperando ([03 §4](03-pipeline.md#idioma-e-canal-de-destino-decisão-d1)). Nenhum vídeo é produzido até o canal ser conectado.

Cada canal tem sua própria fila, ritmo e métricas. A cota de 10 mil unidades/dia da YouTube API é **por projeto do Google Cloud**, não por canal: com 3 canais, são ~3 uploads por dia no total [V]. Mais canais exigem pedir aumento de cota ao Google.

> Os Termos do YouTube tratam vários canais **parecidos** do mesmo dono como spam, e um canal encerrado derruba os outros ligados a ele [V]. Cada canal precisa de nicho e norte realmente diferentes.

## 5. Norte do canal

O **norte** é a linha editorial que todo vídeo do canal segue. É ele que permite um canal publicar muitos vídeos coerentes entre si, como o canal do vídeo do Ashtar Sheran. O admin escreve uma vez; o Roteiro usa em todo vídeo.

### 5.1 Campos

| Campo | Exemplo (canal de espiritualidade) |
|---|---|
| Narrador | Voz calma, de alguém que fala com o ouvinte; **sem dizer que é uma entidade, médico ou pessoa real** |
| Tema central | Desaceleração, presença, rotina, autocuidado emocional |
| Promessa do canal | "20 minutos para respirar e organizar a cabeça" |
| Estrutura padrão | Abertura ligada ao momento → 3 a 7 partes com perguntas abertas → pausa guiada de respiração → fechamento |
| Duração | 15–25 min |
| Tom e vocabulário | Concreto, cotidiano, frases curtas, sem jargão |
| Público | Hipótese e regras de [06-publico](06-publico.md) |
| Temas proibidos | Saúde física, cura, finanças, política partidária |
| Chamada no fim | Comentário livre ("o que você sentiu?"), inscrição |
| Variações | Vozes, músicas, abertura e visual que alternam entre vídeos |

### 5.2 O que se aproveita do Ashtar Sheran e o que fica bloqueado

O vídeo do Ashtar prende por técnicas de retenção, mas o que faz ele vender (e o que derruba canais) é a manipulação. O norte copia o primeiro grupo; as regras do Roteiro ([03 §5](03-pipeline.md#5-etapa-2--roteiro)) bloqueiam o segundo.

| ✅ Aproveita | ❌ Bloqueado | Por que bloqueia |
|---|---|---|
| Carona no momento (publicar ligado a algo que todos estão vivendo) | Persona que diz ser real ("comandante da Frota Intergaláctica") | Falsificação de identidade e persona de IA: encerramento [V] |
| Detalhes do cotidiano (café, chinelo, grupo da família) | Leitura fria apresentada como diagnóstico ("se você sente isso, é porque…") | Manipulação emocional (jul/2026) [V] |
| Loops abertos ("no fim eu explico…") | Jargão pseudocientífico sobre corpo e saúde (Schumann, "campo toroidal") | Desinformação médica [V] |
| Pausa guiada de respiração no meio | Urgência falsa ("amanhã eu não estarei aqui", "janela que fecha") | Tática proibida do Roteiro |
| Falar direto com o ouvinte | Elogio condicionado a ficar ("a maioria saiu, você ficou") | Manipulação emocional |
| Vídeo longo, ritmo calmo | Venda ligada à dor (QR code de e-book 4 vezes) | Spam e práticas enganosas [V]; público 55+ ([06-publico](06-publico.md)) |
| Pergunta aberta para comentar | Comentário-ritual ("comente 'desperto'") | Isca de engajamento |

Com o bloqueio, o canal fica com o formato que segura a audiência e sem o que faz o YouTube derrubar.

## 6. Entidades novas

Somam-se às de [07-especificacao](07-especificacao.md):

| Entidade | Campos principais |
|---|---|
| `User` | email, nome, foto, papel (`user`, `moderator`, `admin`) — do scalex |
| `Session` | do scalex |
| `Niche` | nome, score da Descoberta por idioma, canais de referência, seguido (sim/não) |
| `YoutubeChannel` | id do YouTube, nome, nicho, idioma (único por nicho + idioma), tokens cifrados, estado do token, expira_em, limite diário, ativo |
| `ChannelNorth` | nicho, campos da §5.1, versão (cada edição gera uma versão nova; cada vídeo guarda a versão que usou) |
| `Alert` | tipo (canal faltando, token expirando, cota no limite), nicho, idioma, candidatos esperando, resolvido_em |
| `AuditLog` | quem, o quê, quando: conectar canal, mudar norte, aprovar, descartar, mudar papel |

## 7. Settings

Página **Settings** do admin, no molde do Settings do scalex (`backend/src/settings/`, `backend/src/admin/admin-settings.controller.ts`, `settings.defaults.ts`): uma linha de configuração validada com limites, valores padrão gravados pelo seed e nunca sobrescritos depois.

| Configuração | Opções | Padrão | Quem muda |
|---|---|---|---|
| **Voz** (D11), por canal | Kokoro · Edge-TTS, com a outra de reserva | Kokoro | Admin e moderador |
| **Admins e moderadores** (D12) | E-mails do Google e papel | primeiro admin pelo código de instalação | Admin |
| **Grau de automação** (D3), por canal | Automático · Sugestão · Direto | Sugestão | Admin |
| **Formato** (D4), por canal | Longo · Short · Longo + Shorts de apoio | Longo + Shorts de apoio | Admin e moderador |
| Duração do longo | mín. e máx. em minutos | 8–25 min | Admin e moderador |
| **IA do roteiro** (D5) | Provedor, modelo e ordem de reserva | Gemini → Groq → Cerebras → OpenRouter `:free` | Admin |
| Chaves de API | Uma por provedor, guardadas cifradas | — | Admin |
| Ritmo | Vídeos por semana por canal; teto diário de uploads | 2–3 por semana | Admin |
| Radar | Corte do `ratio` (3x), tamanho máximo do canal de referência, dias de validade do candidato | 3x · 100 mil · 14 dias | Admin |
| Limites anti-cópia | Similaridade máxima com a fonte e com vídeos anteriores | definido na Fase 2 | Admin |

### IA do roteiro: o que vem do scalex

O scalex já tem o que a D5 pede, com provedores gratuitos falando o formato da OpenAI:

| O que copiar | Arquivos do scalex |
|---|---|
| Cliente único para provedores compatíveis com OpenAI | `backend/src/ai-providers/openai-compat.provider.ts` |
| Ordem de reserva quando um provedor falha ou estoura a cota | `model-fallback.ts`, `provider-order.ts`, `ai-errors.ts`, `deadline.ts` |
| Chaves cifradas por provedor | `backend/src/settings/ai-keys.service.ts` (usa `aes-gcm.ts`) |
| Lista de modelos de cada provedor e botão "testar chave" | `backend/src/admin/model-catalog.service.ts`, `provider-test.service.ts` |
| Rotas do admin | `admin-settings.controller.ts` (`ai-models/:provider`, `ai-test/:provider`, `settings`, `ai-keys/:provider`) |

**Provedores que ficam** (gratuitos no scalex, conferidos lá em 02/11/2026): Gemini (AI Studio), Groq, Cerebras, OpenRouter `:free`, Z.ai GLM-4.7-Flash [C]. NVIDIA NIM e Cloudflare dão créditos ou cota diária, então entram só como reserva [C].
**Provedores que saem** (pagos): Claude, OpenAI, DeepSeek e Grok via AIML API, Bytez.

**Ajuste necessário:** no scalex, a rota `settings` inteira é `@AdminOnly`. Na Tríade, formato e duração precisam de uma rota `@StaffOnly` separada, para o moderador poder mudar só esses campos.
