# Ideia: Temas, canais e a página do canal

Data: 2026-12-04 · Mockup: [mockup-2026-12-04-temas.html](mockup-2026-12-04-temas.html) · Estado: aguardando o dono aprovar o mockup. Sem código.

## Problema
"Niche" confunde: os nomes que aparecem como nicho (como "Rapid Motivation Shorts") parecem nomes de canal. A trilha `Niches › Rapid Motivation Shorts › Energia Instantane_a` não mostra qual é o assunto, qual é o canal e onde o canal vende. A criação do nicho também não tem uma sequência clara.

## Usuário
O dono do Tríade, ao criar e organizar os canais.

## Solução desenhada
```
Temas › Motivation (tema) › Rapid Motivation Shorts (canal) › Energia Instantane_a (página do canal)
```
- **Temas** no lugar de Niches.
- **Tema:** o assunto; guarda conteúdo, vídeos de referência e canais.
- **Canal:** a marca no YouTube; guarda vídeos e identidade.
- **Página do canal:** uma página única, com nome próprio, onde o canal vende e mostra os vídeos.
- **Novo tema** em etapas: Tema → Canal → Conteúdo → Referências → YouTube → Página (opcional).

## Abordagens
| | O que é | Esforço | Risco |
|---|---|---|---|
| A (recomendada) | Trocar nomes e trilha, cadastro em etapas, página do canal com nome próprio; no banco, o nicho continua sendo o tema | M | O nome do canal antes de conectar o YouTube precisa ser guardado |
| B | Só trocar os rótulos e a trilha | P | Não resolve a criação nem o nome da página |
| C | Renomear também banco e API (`niche` → `theme`) | G | Muita mudança sem ganho visível; "theme" já é o assunto de cada vídeo no código |

## Fora do escopo
Pagamento dentro do Tríade.

## Mudanças em relação a hoje
- O canal passa a existir antes do YouTube ser conectado (hoje ele nasce na conexão).
- A página do canal ganha nome próprio e mais de um produto (hoje: um produto por canal).

## Critérios de sucesso
O dono cria um tema do zero até o canal sem sair do cadastro e reconhece na trilha o tema, o canal e a página.

## Em aberto (decisão do dono)
1. "Rapid Motivation Shorts" passa a ser o nome do canal e "Energia Instantane_a" o nome da página? Hoje "Energia Instantane_a" é o título do canal no YouTube.
2. Idioma: o painel é em inglês (ADR 0013). Fica "Themes", ou o painel todo passa para português?
3. A página vende vários produtos (como no mockup) ou um só?

## Próximos passos
Aprovação do mockup → `/plano`.
