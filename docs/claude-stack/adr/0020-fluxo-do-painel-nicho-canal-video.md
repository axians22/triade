# 0020. Fluxo do painel: nicho › canal › vídeo, página inicial e passo a passo
Status: aceita | Data: 2026-12-02

## Contexto
O menu tinha oito itens no mesmo nível (Discovery, Videos, New video, Channels, Niches, Settings, Users, Guide), enquanto os dados são uma árvore: o nicho tem canais e o canal tem vídeos. O dono achou as informações bagunçadas e itens do menu desnecessários, desenhou o fluxo Discovery → Nicho → Canal → Vídeos e aprovou um diagrama (`fluxo-2026-12-02.svg`) e um mockup clicável (`mockup-2026-12-02.html`).

## Opções consideradas
1) Só renomear e reordenar o menu. 2) Seguir a árvore: menu curto, uma página por canal com os vídeos dele, página inicial e um passo a passo para quem começa pelo Discovery. 3) Um assistente obrigatório em todas as telas.

## Decisão
Opção 2.
- **Menu:** Home · Discovery · Niches. Guide e Settings viram ícones à direita. Users vira uma aba de Settings (`/settings?tab=users`; `/users` redireciona).
- **Home (`/`):** quatro números (nichos, canais, vídeos no ar, vídeos sendo feitos), a lista **Needs you** (vídeo para assistir e publicar, tema esperando aprovação, canal para reconectar), os próximos vídeos automáticos e os últimos vídeos. Lida de `GET /api/overview` (staff), de `/automation` e de `/channels`.
- **Niches:** cada nicho com os canais dele. A página do nicho traz os canais primeiro, com o formulário de conectar um canal já preso ao nicho.
- **Página do canal (`/channels/:id`):** os vídeos do canal (`GET /api/videos?channelId=`, paginado no servidor), o que a automação fará, os temas esperando aprovação, **Generate new video**, **Delete** em cada vídeo, e a conexão, a identidade e a página pública.
- **Generate new video:** `POST /api/automation/channels/:id/make` (admin). Cria na hora um vídeo a partir do próximo outlier livre, sem nada digitado. Ignora o ritmo semanal e o modo de automação; respeita token, conteúdo do nicho, outliers restantes e vídeo em andamento, e responde o motivo quando não pode.
- **Apagar vídeo:** `DELETE /api/videos/:id` (admin), só para vídeo que não está sendo feito. Apaga a linha e os jobs. **O vídeo no YouTube fica** (o token só tem `youtube.upload` e `youtube.readonly`) e o arquivo MP4 também. A ideia de origem fica, então o outlier não é oferecido de novo ao canal.
- **"North" vira "Content" nas telas.** Código, banco e API continuam com `north`: é só o texto que a pessoa lê.
- **Passo a passo:** uma faixa de quatro passos (escolher o nicho, conferir o conteúdo, criar o canal, primeiro vídeo) com um botão **Continue** em cada tela. Liga quando a pessoa abre o Discovery e desliga em Home, Niches, Settings, Guide ou em **Exit walkthrough**; fica no `sessionStorage`. Quem entra por Niches usa as mesmas telas sem a faixa.
- **O que continua:** `/videos` (todos os vídeos) e `/videos/new` (tema digitado) seguem funcionando pelos endereços e por links, fora do menu. `/channels` segue como a página para onde o Google devolve depois da conexão.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: saber onde cada coisa mora, ver de uma vez o que depende da pessoa, gerar um vídeo com um clique, e começar do zero seguindo quatro passos. Fica mais difícil: não há mais uma lista geral de vídeos no menu (a Home mostra os cinco últimos e os que esperam publicação); apagar um vídeo aqui não o apaga no YouTube, e ele sai da página pública do canal mesmo estando público lá; as capturas e os clipes do Guia mostram as telas antigas até serem refeitos; a lista dos outliers do nicho, que o mockup mostra, ficou para depois.

## Fontes (URL e data de acesso, se houve pesquisa)
Conversa com o dono em 02/12/2026; `plano-2026-12-02-fluxo-do-painel.md`; ADRs 0013, 0017, 0018 e 0019.
