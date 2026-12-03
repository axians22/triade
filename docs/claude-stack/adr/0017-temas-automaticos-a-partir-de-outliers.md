# 0017. Temas automáticos a partir dos vídeos outliers
Status: aceita | Data: 2026-12-01

## Contexto
O painel só fazia vídeo com tema digitado em **New video**. O `Automation mode` e o ritmo semanal existiam no Settings, mas nada os usava. O dono pediu que nada seja digitado: os vídeos outliers do nicho escolhido na Descoberta devem virar, modificados, os vídeos dos canais dele.

## Opções consideradas
1) Um agendador que, para cada canal, pega o próximo outlier do nicho e pede à IA um tema novo modelado nele. 2) Esperar o Radar completo da Fase 2 (niche-finder, last30days, score, alerta de canal faltando). 3) Baixar o vídeo outlier e republicar com alterações.

## Decisão
Opção 1. A opção 3 foi recusada: republicar vídeo de terceiros, mesmo alterado, viola direito autoral e a política de conteúdo reutilizado do YouTube, e derruba o canal. O que se reaproveita é a **ideia** do outlier (ângulo, gancho, promessa); roteiro, narração e imagens são sempre novos.
- **De onde vêm os outliers:** das amostras (`niche_candidates.samples`, até 10 por candidato) do candidato que criou o nicho e de todo candidato posterior com a mesma semente e idioma. Assim a Descoberta semanal reabastece os nichos sem gastar cota a mais. Um nicho criado à mão não tem outliers e não recebe temas. *(Atualizado em 02/12/2026: um nicho feito à mão ganha vídeos de referência pela busca da página do nicho, [ADR 0022](0022-videos-de-referencia-para-nicho-feito-a-mao.md).)*
- **Um outlier por canal, uma vez:** tabela `video_ideas` com `(channel_id, source_video_id)` único. A cada vez vai o outlier ainda não usado com a maior razão sobre a mediana do canal dele.
- **Pedido à IA:** `AiService.generateJson`, instruções fixas; o norte, o outlier (título, views, razão, duração) e os temas já usados pelo canal vão **como dados entre tags, escapados**. A IA devolve `theme` (até 200) e `howItShouldBe` (até 1.000) no idioma do canal. Regras: não copiar nem traduzir o título, não reusar nomes, personagens, marcas ou o nome do canal; ficar dentro do norte e fora dos temas proibidos; não repetir tema.
- **Modos (Settings › Automation):** `auto` cria o vídeo na hora (ideia `ACCEPTED`, `videos.created_by_id` nulo); `suggest` grava a ideia `SUGGESTED` e espera staff em **Videos** (**Make this video** ou **Dismiss**); `direct` desliga. Um outlier dispensado não volta para aquele canal, e a dispensa não conta para o ritmo.
- **Ritmo:** um tema a cada `7 dias ÷ média(weeklyVideosMin, weeklyVideosMax)` por canal (2 a 3 por semana dá um a cada 2,8 dias), contado do último tema não dispensado. O primeiro sai na primeira passada.
- **Quando não escreve:** modo `direct`; token do canal expirado ou recusado; nicho sem norte; sugestão pendente; sem outliers; vídeo do canal ainda em produção. O motivo aparece por canal no cartão **Automation** da página Videos.
- **Agendador:** `@Cron` a cada 10 minutos dentro da API (`IdeasService.cron`), desligado junto com o worker (`WORKER_ENABLED`). Falha da IA só registra aviso; a passada seguinte tenta de novo.
- **Rotas:** `GET /api/automation` (staff), `POST /api/automation/run` (admin: uma passada agora, respeitando o ritmo), `POST /api/automation/ideas/:id/accept` e `/dismiss` (staff). `VideoView.source` mostra o outlier de origem.
- **O que continua manual:** tornar o vídeo público. O upload segue privado; a API do YouTube mantém privados os vídeos enviados por projeto não auditado.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: o canal recebe vídeos sem ninguém digitar tema, com a origem de cada um visível. Fica mais difícil: a qualidade do tema depende do outlier e da IA gratuita (no modo `auto` ninguém revisa antes do roteiro); o formato e a voz ainda são globais no Settings, então canais de idiomas ou formatos diferentes precisam de ajuste por canal no futuro; com 10 amostras por candidato, um canal consome um nicho em cerca de um mês se a Descoberta semanal não trouxer outliers novos daquela semente.

## Fontes (URL e data de acesso, se houve pesquisa)
Pedido do dono em 01/12/2026; ADRs 0008 e 0015; docs/05-plano.md (D3, Fase 2); política de uploads de projetos não verificados da YouTube Data API (`videos.insert`, vídeos restritos a privado até a auditoria).
