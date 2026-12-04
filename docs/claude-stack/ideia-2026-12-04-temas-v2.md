# Ideia (revisão): tema, assunto, canais e página

Data: 2026-12-04 · Mockup atual: [mockup-2026-12-04-temas-v3.html](mockup-2026-12-04-temas-v3.html) (o [v2](mockup-2026-12-04-temas-v2.html) tinha mais telas) · Estado: aguardando o dono confirmar. Sem código.
Substitui a estrutura de [ideia-2026-12-04-temas.md](ideia-2026-12-04-temas.md).

## O que o dono descreveu
"Tema 1 - Esporte: dentro vai ter uma lista de canais criados vinculados a Esporte. Ex.: Cruzeiro (vai ter os canais referentes ao Cruzeiro), Vôlei. Ex. 2: Comédia - Trapalhões - canais referentes aos Trapalhões."

## Estrutura
```
Tema (Esporte) › Assunto (Cruzeiro) › Canal (vários) › Página do canal (uma, onde vende)
```

## Cadastro em etapas
Tema → Assunto → Canal → Conteúdo → Referências → YouTube → Página (opcional). Cada botão "Novo …" abre o cadastro na etapa certa.

## O que muda em relação à fase 1 (feita, sem commit)
| Hoje no sistema | Passa a ser |
|---|---|
| não existe | **Tema** (novo nível: nome e lista de assuntos) |
| nicho (chamado Theme na fase 1) | **Assunto**: conteúdo, vídeos de referência e canais |
| canal: um por idioma em cada nicho, nasce ao conectar o YouTube | vários canais por assunto, criados com nome antes de conectar |
| página do canal (`/channels/:id/page`) | igual |

Dados reais: o tema novo "Motivation" recebe o assunto "Rapid Motivation Shorts" (a renomeação de hoje é desfeita) e o canal "Energia Instantane_a". Os demais nichos ganham um tema escolhido pelo dono.

## Abordagens
| | O que é | Esforço | Risco |
|---|---|---|---|
| A (recomendada) | Tema como nível novo acima do nicho; canal passa a existir sem YouTube e sem o limite de um por idioma | G | Muda a base do canal: conexão, automação e vídeos precisam tratar canal sem YouTube |
| B | Só o nível Tema acima do nicho; canais continuam nascendo na conexão, um por idioma | M | Não dá para listar canais ainda não conectados nem ter dois canais em português no mesmo assunto |
| C | Tema como etiqueta de texto no nicho, usada para agrupar a lista | P | Sem página do tema; erro de digitação cria tema repetido |

## Menos telas (pedido do dono em 04/12)
| Hoje | Fica |
|---|---|
| Home | avisos no topo de Temas |
| Lista de temas e uma tela por tema | uma árvore que abre e fecha |
| Canal e Página do canal | uma tela com as abas Vídeos, Página de venda e Ajustes |
| Discovery no menu | "Procure para mim" dentro de + Novo |
| Novo vídeo no menu ou em tela solta | botão dentro do canal |

Menu: Temas, ? e ⚙. Conteúdo e referências abrem pelo botão dentro de cada assunto.

## Fora do escopo
Pagamento dentro do Tríade.

## Critério de sucesso
O dono abre Esporte, vê Cruzeiro e Vôlei e, dentro de cada um, os canais.

## Em aberto
1. Nome do nível do meio no painel: "Subject" (assunto), "Niche" ou outro.
2. Um assunto pode ter vários canais no mesmo idioma? O desenho considera que sim.

## Próximos passos
Confirmação do dono → `/plano`.
