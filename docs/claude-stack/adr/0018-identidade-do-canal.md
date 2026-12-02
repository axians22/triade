# 0018. Identidade do canal
Status: aceita | Data: 2026-12-01

## Contexto
Com os vídeos saindo sozinhos (ADR 0017), cada vídeo era uma peça solta: voz global do Settings, nenhum fecho em comum, canal sem descrição, avatar nem banner. O dono pediu uma identidade para o canal, para que as pessoas se apoiem nele. Num canal sem rosto, o que o espectador reconhece é a voz, a frase que se repete, a promessa e o visual.

## Opções consideradas
1) Identidade por canal guardada no painel: textos pela IA gratuita, voz fixa, avatar e banner desenhados pelo próprio painel. 2) Pôr a identidade no norte do nicho. 3) Gerar avatar e banner com IA de imagem e aplicar tudo pelo YouTube (`channels.update`, `channelBanners.insert`).

## Decisão
Opção 1. A opção 2 não serve porque o norte é do nicho e em inglês, e um nicho tem um canal por idioma. A opção 3 pediria o escopo `youtube` completo (hoje só upload e leitura, ADR 0007) e um provedor de imagem pago.
- **O que é a identidade:** `tagline` (slogan, até 80), `about` (descrição do canal, até 1.000), `signOff` (frase que fecha todo vídeo, até 160) e `colors` (`background`, `primary`, `accent` em `#rrggbb`). Fica em `youtube_channels.identity` (JSONB, nulo até ser criada), no idioma do canal.
- **Voz do canal:** `youtube_channels.voice_name` (voz Edge TTS). Quando preenchida vale sobre a do Settings, então canais de idiomas diferentes convivem. O select mostra as vozes do idioma do canal.
- **Pedido à IA:** `POST /api/channels/:id/identity` (admin). Instruções fixas; o nome do canal e o norte atual vão **como dados entre tags, escapados**. Regras: nada de pessoa, marca ou instituição real, nada de promessa de saúde ou dinheiro, fecho sem "curta e se inscreva" nem urgência falsa. Resposta inválida é `ai_bad_output` e não mexe no que estava guardado. `PUT /api/channels/:id/identity` grava a edição do admin com o mesmo esquema.
- **Em todo vídeo:** a etapa SCRIPT avisa a IA do fecho (ela não escreve despedida) e o código **acrescenta** a assinatura como última frase do roteiro e o slogan como última linha da descrição, uma vez só. Não depende de a IA obedecer.
- **Avatar e banner:** SVG montado no painel a partir do nome e das cores (iniciais no avatar; nome e slogan na faixa central do banner, que todo aparelho mostra) e baixado como PNG de 800×800 e 2560×1440. O dono sobe os dois e cola o texto "Sobre" no YouTube Studio › Personalização.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: todo vídeo do canal tem a mesma voz e o mesmo fecho, e o canal sai com slogan, descrição e arte coerentes em minutos. Fica mais difícil: avatar e banner são tipográficos e simples; aplicar no YouTube continua manual; trocar a assinatura não altera vídeos já feitos; o fecho ocupa alguns segundos de um Short de 1 minuto.

## Fontes (URL e data de acesso, se houve pesquisa)
Pedido do dono em 01/12/2026; ADRs 0007, 0016 e 0017; tamanhos de imagem do canal na Ajuda do YouTube (banner 2560×1440 com área segura de 1546×423; foto de perfil de pelo menos 98×98).
