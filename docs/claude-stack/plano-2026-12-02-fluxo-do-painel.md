# Plano · reorganização do fluxo do painel · 2026-12-02

Origem: conversa com o dono em 02/12/2026, diagrama `fluxo-2026-12-02.svg` e mockup aprovado `mockup-2026-12-02.html` ("Isso, implemente isso").

## Objetivo

O menu tem 8 itens no mesmo nível, mas os dados são uma árvore: nicho › canal › vídeo. O painel passa a seguir essa árvore, ganha uma página inicial e um passo a passo que só aparece para quem entra pelo Discovery.

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| 1 | Menu: **Home · Discovery · Niches**; Guide e Settings como ícones à direita | pedido do dono |
| 2 | Users vira aba de Settings (`/settings?tab=users`); `/users` redireciona | sai do menu sem perder a tela |
| 3 | `/videos` e `/videos/new` saem do menu, as rotas continuam (links antigos, criação manual) | "gerar manual" continua existindo |
| 4 | Página nova do canal `/channels/:id`: vídeos (paginados no servidor), gerar novo, apagar, automação, identidade, página pública | o canal é onde os vídeos moram |
| 5 | "North" passa a se chamar "Content" **só nos textos das telas**; código, banco e API mantêm `north` | sem migração nem quebra de contrato |
| 6 | Passo a passo: liga ao abrir `/discovery`, desliga em Home, Niches, Settings, Guide ou em "Exit"; fica em `sessionStorage` | "só quando for para o discovery" |
| 7 | Apagar vídeo: só no Tríade (linha e jobs). O vídeo no YouTube e o arquivo MP4 ficam | o token só tem `youtube.upload` e `youtube.readonly`; apagar no YouTube exigiria novo escopo. **Pendente de confirmação do dono** |
| 8 | "Generate new video" ignora o ritmo semanal e o modo (sempre cria o vídeo), mas respeita token, conteúdo, outliers e vídeo em andamento | botão manual tem que funcionar na hora |
| 9 | O canal continua nascendo da conexão com o YouTube (a API do YouTube não cria canais) | limite externo |

## Arquitetura

```
 web                                             api
 /            HomePage ───────────────► GET /overview            (novo, staff)
 /discovery   DiscoveryPage  ┐
 /niches      NichesPage     │ faixa de passos (Walkthrough, sessionStorage)
 /niches/:id  NicheDetail    │
 /channels/:id ChannelPage ──┼────────► GET /videos?channelId=   (filtro novo)
 /videos/:id  VideoDetail  ──┘          POST /automation/channels/:id/make (novo, admin)
                                        DELETE /videos/:id       (novo, admin)
```

## Passos

1. **API**
   - `GET /videos?channelId=`; `VideoView` ganha `nicheId` e `nicheName` (migalhas).
   - `DELETE /videos/:id` (admin): 409 `invalid_state` enquanto o vídeo está em andamento; a ideia de origem fica (o outlier não volta para a fila).
   - `POST /automation/channels/:id/make` (admin): responde `{ result }` com `video`, `failed` ou o motivo do bloqueio.
   - `GET /overview` (staff): contagens, vídeos esperando publicação (5 + total), últimos 5 vídeos.
   - Testes de integração: filtro, apagar (estados e papéis), make (ritmo ignorado, bloqueios, papéis), overview (papéis e números).
2. **Web**
   - `Layout`: menu novo, ícones, faixa do passo a passo.
   - `HomePage`, `ChannelPage`; `NichesPage` com os canais de cada nicho; `NicheDetailPage` com migalha, canais primeiro e "Content"; `VideoDetailPage` com migalha e Delete; Settings com a aba Users.
   - Textos "north" → "content" nas telas e no guia.
   - Testes: menu, home, página do canal (gerar, apagar, paginação), passo a passo (liga e desliga), aba Users.
3. **Docs**: ADR 0020, `progresso.md`, README.

## Casos de borda

- Canal desconectado: a página abre, sem "Generate new video".
- Gerar com vídeo em andamento, sem outliers, sem conteúdo ou com token vencido: mensagem própria para cada motivo.
- Apagar vídeo em andamento: recusado; cancelar antes.
- Duas gerações ao mesmo tempo para o mesmo outlier: a restrição única `(channel_id, source_video_id)` deixa passar só uma; a outra responde `failed`.
- Listas: vídeos do canal com página e total no servidor. Nichos e canais continuam sem paginação (dezenas, não milhares; já era assim).

## Fora do escopo

- Apagar o vídeo no YouTube e o MP4 em disco.
- Lista dos outliers do nicho na tela do nicho (o mockup mostra; fica para depois).
- Criar o canal no YouTube pelo painel.

## Pronto quando

Lint, typecheck e testes da API e do web passam; as telas conferidas no navegador contra o mockup.
