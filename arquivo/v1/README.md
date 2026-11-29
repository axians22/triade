# Tríade

Plataforma local para **produção assistida** de vídeos sem rosto (faceless) no YouTube. O sistema é organizado em três motores (por isso o nome) e um loop de aprendizado:

| Motor | O que faz |
|---|---|
| **Content Intelligence** | Nichos, temas, outliers, pesquisa e evidências |
| **Narrative Intelligence** | Estratégia emocional, hook, mapa de retenção, roteiro |
| **Production Intelligence** | Voz, visuais, montagem, legendas, thumbnail, publicação |
| **Learning Loop** | As métricas do YouTube alimentam os três motores |

> **Status: fase de viabilidade.** Este repositório contém **apenas documentação e diagramas**. Ainda não há código.

## Princípio

Desde julho de 2025, o YouTube tira da monetização canais com conteúdo "inautêntico", que é genérico, feito em template, emocionalmente manipulativo ou apresentado por personas de IA que se passam por especialistas. Por isso a Tríade busca **variedade, qualidade e decisão humana**, não volume. Cada afirmação usada pelo sistema carrega um **nível de evidência**.

## Documentos

| # | Documento | Conteúdo |
|---|---|---|
| 00 | [Visão geral](docs/00-visao-geral.md) | Problema, proposta, princípios, escopo |
| 01 | [Plano de viabilidade](docs/01-viabilidade.md) | Mercado, técnica, finanças, regras, riscos, critérios de decisão |
| 02 | [Skills](docs/02-skills.md) | Skills de agente que podemos usar e como verificá-las |
| 03 | [Repositórios GitHub](docs/03-repositorios.md) | Repositórios por componente, com licença e modo de uso |
| 04 | [Plano](docs/04-plano.md) | Fases, entregas e portões de decisão |
| 05 | [Diagramas de negócio](docs/05-diagramas-negocio.md) | Diagramas de atividade do lado negocial |
| 06 | [Diagramas de arquitetura](docs/06-diagramas-arquitetura.md) | Componentes, pipeline e máquina de estados |
| 07 | [Prompt para o agente (v2)](docs/07-prompt-agente-v2.md) | Especificação para o agente que vai implementar |
| 08 | [Público](docs/08-publico.md) | Países, idades, público provável do nicho, regras éticas e como medir |
| — | [Pesquisa](docs/pesquisa/estrategias-canais-dark-youtube.md) | Relatório sobre estratégias de canais dark ([notas](docs/pesquisa/notas/)) |

Os diagramas estão em **Mermaid**. Eles aparecem renderizados no GitHub e no VS Code com a extensão *Markdown Preview Mermaid Support*.
