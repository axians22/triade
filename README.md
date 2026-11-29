# Tríade

Fábrica automática de vídeos sem rosto (faceless) para o YouTube, rodando **inteira num servidor** e com **custo zero**. O nome vem das três etapas:

| Etapa | O que faz |
|---|---|
| **1 · Radar** | Encontra os vídeos fora da curva (outliers) do nicho e o que está em alta agora |
| **2 · Roteiro** | Transforma o formato vencedor num vídeo **novo**: título, thumbnail, hook e roteiro |
| **3 · Produção** | Gera o MP4 pronto (imagens, voz, legendas, música) e sobe no YouTube |

Um **loop de aprendizado** usa as métricas dos vídeos publicados para escolher melhor os próximos temas.

**Entrada:** nada (o Radar sugere) ou só *tema + como vai ser*. **Saída:** vídeo pronto, enviado como privado para você publicar.

> **Status: fase de planejamento.** Este repositório contém **apenas documentação e diagramas**. Ainda não há código. A versão anterior (produção assistida em máquina local) está em [arquivo/v1](arquivo/v1/).

## Princípio

O sistema copia o **formato** dos outliers (estrutura, ritmo, tipo de título), nunca o **conteúdo**. Desde julho de 2025 o YouTube desmonetiza conteúdo "inautêntico": genérico, repetitivo, feito em série a partir de template. Uma fábrica automática só sobrevive se cada vídeo sair diferente dos outros e diferente da fonte. Por isso há checagem anti-cópia e anti-repetição em toda produção.

## Documentos

| # | Documento | Conteúdo |
|---|---|---|
| 00 | [Visão geral](docs/00-visao-geral.md) | Problema, proposta, o que é automático e o que não é |
| 01 | [Viabilidade](docs/01-viabilidade.md) | Custo zero, servidor gratuito, cotas, receita, regras e riscos |
| 02 | [Ferramentas](docs/02-ferramentas.md) | O melhor das skills e repositórios: o que entra, como roda e o que ficou de fora |
| 03 | [Pipeline e negócio](docs/03-pipeline.md) | Etapas, score de outlier, regras anti-cópia e diagramas de negócio |
| 04 | [Arquitetura](docs/04-arquitetura.md) | Servidor, componentes, estados e diagramas técnicos |
| 05 | [Plano](docs/05-plano.md) | Fases, portões de decisão e decisões pendentes |
| 06 | [Público](docs/06-publico.md) | Países, idades e regras éticas de público |
| 07 | [Especificação para o agente](docs/07-especificacao.md) | O que o agente que vai implementar precisa saber |
| 08 | [Aplicação](docs/08-aplicacao.md) | Login com Google e papéis (do scalex), canais do YouTube, norte do canal |
| — | [Pesquisa](docs/pesquisa/estrategias-canais-dark-youtube.md) | Relatório sobre estratégias de canais dark ([notas](docs/pesquisa/notas/)) |
| — | [Caso Ashtar](docs/pesquisa/caso-ashtar-funil.md) | O funil por trás do vídeo: e-book na Hotmart e os outros produtos do vendedor |
| — | [Página visual](visao/triade.html) | Tudo isso numa página HTML |

Marcações de fonte: **[V]** verificado, **[G]** guru ou vendedor, **[A]** autorrelato, **[E]** estimativa nossa, **[C]** precisa confirmar antes de usar.
