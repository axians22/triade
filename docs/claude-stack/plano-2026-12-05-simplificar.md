# Plano · simplificar o Tríade (05/12/2026)

Pedido do dono: excluir o que não for preciso, conforme a proposta mostrada em BPMN.

**Situação: concluído em 05/12.** O dono decidiu depois da proposta: ficam a **Descoberta**, os **vídeos de referência**
(F2.19) e a **identidade do canal** (F2.20). Passo 0 feito (backup em
`~/.local/share/triade-backups/triade-antes-de-simplificar-2026-12-05.dump`, restauração conferida). Passos 1 e 2
feitos juntos (F2.21), com a tela de Guia. Passo 3 feito (F2.22): saíram o agendamento e as sugestões de vídeo, as
ideias de nome e os ajustes de automação, ritmo semanal e radar. Fica o **Generate new video**, sob demanda, a partir
dos vídeos de referência (a tabela `video_ideas` registra as referências já usadas). Temas e `overview` saíram
(F2.23); a tela inicial é a lista de canais. Login, usuários e instalação saíram (F2.24,
[ADR 0029](adr/0029-sem-login.md)). Nicho, canal e conteúdo viraram um canal só com um texto (F2.25,
[ADR 0030](adr/0030-um-canal-com-um-texto.md); nenhum nicho foi descartado). Limpeza do passo 6 feita (F2.26): saiu o formato `long_with_shorts`.

## O que fica

```
Canal (nome, idioma, texto) ─▶ assunto digitado ─▶ SCRIPT ─▶ RENDER ─▶ UPLOAD (privado)
        │                                                              ▲
        └── conectar YouTube (pode ser depois; o vídeo espera) ────────┘
Ajustes: chaves (IA, Pexels, Pixabay), vídeo (formato, duração, voz, limite diário), cliente Google
```

Fila no Postgres, factory, player e download do MP4, retry/cancelar/apagar, modo local sem login.

## O que sai

| Área | API | Web | Banco |
|---|---|---|---|
| E-book, PDF, venda, cartões | `ebook`, `pdf`, `channel-product`, `channel-offers` | `ChannelEbook`, `ChannelProduct`, `ChannelOffers` | `channel_ebooks`, `product`, `offers` |
| Blog e páginas públicas | `blog` (inclui a checagem de visibilidade) | `pages/blog`, `ChannelPublicPage`, `ChannelSitePage`, rotas públicas do `server.mjs` | `public_slug`, `page_name`, `youtube_privacy`, `youtube_checked_at` |
| Automação | `automation` | `AutomationCard` | `video_ideas` (se as referências não precisarem) |
| Ideias de nome | `channel-names` | `ChannelNames` | `channel_name_ideas` |
| Temas, nichos e conteúdo em campos | `themes`, `niches`, `overview` | `pages/themes`, `pages/niches`, `VideosPage`, `NeedsYou`, `GuidePage` | `themes`, `niches`, `niche_norths` |
| Usuários, papéis, login | `auth`, `users`, `setup` | `auth`, `UsersPage`, telas de login e instalação | `users`, `sessions`, `setup_codes` |

Ficam: Descoberta (com a chave `youtube`, a rodada semanal e os ajustes dela), vídeos de referência e identidade.

Ajustes que ficam sem uso saem junto: automação, ritmo semanal, radar, dias de sessão e o formato
`long_with_shorts` (não gera Shorts).

## Modelo novo

- `channels` (sai de `youtube_channels` + `niches`): `name`, `language`, `about`, voz, limite diário e a conexão
  do YouTube.
- `videos`: `topic` (era `theme`), `how_it_should_be`, `channel_about` (cópia do texto no pedido, no lugar da versão
  do conteúdo).
- Migração dos dados: `name` vem do nicho; `about` vem do `prompt` da versão atual ou, vazio, dos campos dela
  concatenados; cada vídeo recebe o texto da versão que usou. Nichos sem canal viram canais sem conta (decisão na
  implementação, para não apagar nada).

## Decisões (escolha conservadora; o dono pode mudar)

1. **Sem login, só uso local.** `docker-compose.prod.yaml` e a seção do Coolify saem: publicados sem login,
   deixariam o painel aberto. O túnel e o modo local atuais continuam.
2. **OAuth do YouTube** perde a checagem de sessão; o `state` assinado passa a ficar preso a um cookie `HttpOnly`
   do navegador que começou a conexão.
3. **Podar, não reescrever.** Fila, factory, cifra das chaves e envio ao YouTube não mudam de comportamento.
4. **Documentos antigos ficam** (ADRs, planos, pesquisa, mockups, BPMN): são histórico. Um ADR novo marca o que
   deixou de valer. `data/` não é tocado.

## Passos

Cada um termina com testes, typecheck e lint verdes em `api` e `web`, e um commit.

| # | Passo | Verificação |
|---|---|---|
| 0 | Confirmar o commit da `triade-2d`; `pg_dump` do banco `triade` para fora do git; suíte verde de partida | dump restaura num banco vazio |
| 1 | Tirar e-book, PDF, venda e cartões | painel e API sobem; `pipeline.int` passa |
| 2 | Tirar blog e checagem de visibilidade | `/blog` e `/api/public/*` respondem 404 |
| 3 | Tirar automação e ideias de nome | Descoberta, referências e identidade continuam funcionando |
| 4 | Trocar tema/nicho/conteúdo por canal com um texto (migração com dados) | os 3 canais e 3 vídeos existentes continuam abrindo e tocando |
| 5 | Tirar usuários, login e instalação; ajustar OAuth | escrita com Origin errada segue recusada; `state` sem o cookie é recusado |
| 6 | Limpar Ajustes, menu, README, `.env.example`, compose; um ADR novo e `progresso.md` | instalação do zero segue o README |
| 7 | `/testar`, `/seguranca`, `/revisar`, `/entregar` | commit local; push só a pedido |

## Testes

- Saem os testes das áreas removidas.
- Ficam e são adaptados: `pipeline`, `queue`, `videos`, `channels`, `unconnected`, `script-step`, `render-step`,
  `upload-step`, `settings`, `ai-keys`, `google-client`, `local-mode`, `schema`, `health`.
- Novos: migração com dados (passo 4), `state` do OAuth preso ao cookie (passo 5), roteiro a partir do texto do canal,
  incluindo texto com `<` e `&`.

## Riscos

- **Perda de dados:** e-book, produto e nichos sem canal saem do banco. O dump do passo 0
  é o caminho de volta, junto com o commit anterior.
- **Qualidade do roteiro:** um texto livre guia menos que os campos separados. Gerar um roteiro real depois do
  passo 4 e comparar.
- **Testes em paralelo:** as sessões dividem o banco `triade_test`. Em 05/12 a suíte de integração falhou no
  `resetDatabase` enquanto a outra sessão trabalhava (causa provável, não confirmada).
