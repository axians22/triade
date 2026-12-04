# 0024. Themes no painel, e nomes próprios para o canal e a página
Status: aceita | Data: 2026-12-04

## Contexto
"Niche" confundia: os nomes que apareciam como nicho pareciam nomes de canal, e a trilha `Niches › nicho › canal` não mostrava qual é o assunto, qual é o canal e onde o canal vende. O dono pediu "Temas" e a trilha tema › canal › página, e aprovou o mockup `mockup-2026-12-04-temas.html`.

## Opções consideradas
1) Trocar rótulos e trilha e dar nome próprio ao canal e à página. 2) Só trocar os rótulos. 3) Renomear também banco e API (`niche` → `theme`).

## Decisão
Opção 1.
- **No painel, o nicho se chama Theme** (o painel segue em inglês, ADR 0013). Banco, API e código continuam `niche`. O "theme" de cada vídeo passa a aparecer como **topic**.
- Endereços `/niches*` redirecionam para `/themes*`.
- `youtube_channels.display_name` é o nome do canal no painel e `page_name` o nome da página pública, do que ela vende e do e-book. Vazios, valem o título do YouTube. Nada disso muda o canal no YouTube.
- O nome escolhido no tema para um idioma vira o `display_name` do canal quando ele é conectado.
- **Cada canal tem uma página** (`/channels/<id>/page`), onde ficam o endereço público e o produto.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- A trilha diz o que é cada nível.
- Código e painel usam palavras diferentes para a mesma coisa (`niche`/Theme, `theme`/topic).
- Trocar o nome da página muda a marca nos PDFs do e-book, que são montados a cada download.
- O canal continua nascendo na conexão com o YouTube; antes disso o nome escolhido fica no tema.
