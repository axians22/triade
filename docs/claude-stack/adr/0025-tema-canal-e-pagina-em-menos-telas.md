# 0025. Tema › Canal › Página, com menos telas
Status: aceita | Data: 2026-12-04 | Substitui em parte a [0024](0024-temas-canal-e-pagina.md)

## Contexto
Depois da fase 1, o dono corrigiu a estrutura: **Tema** é o assunto amplo (Esporte, Comédia) e dentro dele há uma lista de canais (Cruzeiro, Vôlei, Trapalhões). Também pediu menos telas e um cadastro em etapas. O nível intermediário "assunto", desenhado nos mockups v2 e v3, saiu: o próprio canal é o assunto.

## Opções consideradas
1) O nicho de hoje passa a ser o **canal**, e uma tabela `themes` agrupa os nichos. 2) Separar o canal numa entidade nova, entre o nicho e a conexão do YouTube. 3) Reescrever a aplicação.

## Decisão
Opção 1.
- Tabela `themes` e `niches.theme_id` (apagar o tema deixa os canais em "No theme"). Banco, API e código continuam chamando o canal de `niche`.
- Cada canal tem **no máximo uma conta do YouTube ativa**. `youtube_channels.display_name` (ADR 0024) sai: o nome do canal é o do nicho. Para outro idioma, cria-se outro canal.
- Telas: a árvore tema › canal (com "Needs you" no topo), o canal em três abas (Videos, Sales page, Settings) e o cadastro em seis etapas, que grava a cada etapa. O menu fica com Themes, ? e ⚙. Saem a Home, a lista de canais, o filtro por país e o passo a passo do Discovery.
- A página do canal aceita até 6 **cartões** (`youtube_channels.offers`), grátis ou pagos. Cartão pago só aparece com o vendedor do produto identificado e o canal ativo; o link é sempre https. O Tríade continua sem cobrar nada.
- O rascunho do conteúdo e os nomes sugeridos pela IA não são gravados até o admin salvar.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- Um só lugar para tudo de um canal, que pode existir antes do YouTube.
- Código e painel usam palavras diferentes (`niche`/channel, `youtube_channels`/conta do YouTube, `theme`/topic).
- Um mesmo assunto em dois idiomas vira dois canais, cada um com o seu conteúdo e referências.
- Endereços antigos redirecionam, inclusive os que levavam o id da conexão do YouTube.
- As capturas e os clipes do Guia que mostravam as telas antigas foram removidos; falta regravá-los.
