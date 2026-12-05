# 0027. Página e vídeos antes de conectar o YouTube
Status: aceita | Data: 2026-12-05 | Altera em parte [0007](0007-conexao-do-youtube.md) e [0025](0025-tema-canal-e-pagina-em-menos-telas.md)

## Contexto
Página, vídeos, produto e e-book pendem da linha de `youtube_channels`, que só existia depois do OAuth. O dono quer montar a página e produzir vídeos antes; só a postagem espera a conexão.

## Opções consideradas
1) Linha de `youtube_channels` sem conta, preenchida depois pelo OAuth. 2) Mover página e vídeos para `niches` ou uma tabela nova. 3) Estado novo "aguardando conexão" no vídeo.

## Decisão
Opção 1. `youtube_channel_id`, `connected_at` e `expires_at` aceitam NULL, todos juntos (CHECK), no máximo uma linha assim por canal. A fila não pega o job UPLOAD dessas linhas; o vídeo fica `RENDERED` e é postado, privado, quando a conta conectar.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- A página pode **vender antes de haver YouTube**, com as mesmas travas (vendedor identificado, e-book aprovado, link https).
- Nada se publica sozinho na web: a página só fica pública quando o admin define o endereço.
- Vídeos prontos são postados sozinhos na conta que conectar, respeitando o teto diário.
- `active` deixa de significar "conectado": quem precisa da conta olha `youtube_channel_id`.
