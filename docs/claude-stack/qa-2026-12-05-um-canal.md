# QA · um canal com um texto (05/12/2026)

## Testado

- API: 343 testes unitários e 136 de integração (o arquivo `channels.int` rodado de novo após o ajuste da revisão),
  typecheck e lint. Web: 93 testes, typecheck, lint e build.
- Migração ensaiada numa cópia restaurada do banco real e depois aplicada: 11 canais, 4 vídeos, 12 candidatos ligados,
  a conta conectada com os tokens. Backup antes:
  `~/.local/share/triade-backups/triade-antes-de-um-canal-2026-12-05.dump`.
- App reconstruída: `/api/health` ok; os 4 MP4 respondem 206 com `Range`; lista, canal, ajustes, pop-up de referências,
  vídeos, player, novo vídeo, Descoberta, Ajustes e cadastro abertos no Chromium, sem erro de console e sem escrita.
- Recusas: conectar fora do `PUBLIC_URL` (409 `wrong_address`), `Origin` estranho (403), corpo inválido e `pageSize`
  101 (400), `/api/niches` (404), apagar canal conectado (409 `channel_in_use`), trocar idioma dele (409).

## Bugs

Nenhum no teste. A revisão achou um (baixo), corrigido: canal apagado durante a conexão com o Google levava a uma tela
"Not found" sem o motivo; agora volta à lista com o aviso.

## Não testado

- Roteiro real com a IA a partir do texto novo (gasta a chave do dono e pode enviar vídeo ao canal conectado).
- Consentimento real do Google com as rotas novas.
