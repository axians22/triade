# 02 · Skills de agente

Skills (`SKILL.md`) e plugins que podem acelerar a pesquisa, o roteiro e a produção. Dados conferidos em 28/11/2026.

> ⚠️ **Nenhuma skill de terceiros é instalada sem passar antes pela `/verificar-skill`** (quarentena, varredura e veredito). Skills rodam com as permissões do agente e podem ler arquivos, usar a rede e executar comandos.

## 1. Já disponíveis neste ambiente

| Skill | Uso na Tríade |
|---|---|
| `last30days` | Ver o que as pessoas estão discutindo sobre um tema nos últimos 30 dias (Reddit, X, YouTube, TikTok, HN). Alimenta o **Topic Research** |
| `anthropic-skills:deep-research` | Pesquisa aprofundada com várias fontes e relatório (usada para o estudo de canais dark) |
| `ideia` / `plano` | Questionar a ideia e revisar o plano de engenharia antes de implementar |
| `criar` | Quando chegar a hora do código: design doc, ADRs, plano e implementação |
| `verificar-skill` | Verificação de segurança de skills, plugins e MCPs de terceiros |
| `security-audit` / `seguranca` | Auditoria do código e do fluxo OAuth na Fase 3 |
| `testar` / `revisar` | QA e code review nas fases de código |
| `dataviz` | Gráficos do painel de métricas na Fase 4 |
| `anthropic-skills:negocio-financeiro` | Refinar os cenários de receita e o ponto de equilíbrio |
| `anthropic-skills:negocio-conselho` | Testar a tese de negócio com várias lentes antes do G0 |

## 2. Skills externas candidatas

| Skill | ⭐ | Licença | Para quê | Atenção |
|---|---|---|---|---|
| [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | 76,6k | MIT | Fonte da skill `last30days`: pesquisa social pelo engajamento real | X via cookies do navegador; TikTok e Instagram exigem ScrapeCreators (pago) |
| [ScrapeCreators/social-media-research-skills](https://github.com/ScrapeCreators/social-media-research-skills) | 8,2k | MIT | Posts fora da curva, mineração de comentários, análise de concorrentes e tendências em TikTok, Instagram, YouTube, Reddit e X | Depende da API paga ScrapeCreators |
| [Jakeschincariol/youtube-agent-skill](https://github.com/jakeschincariol/youtube-agent-skill) | 7,9k | MIT | 11 skills: `/yt-script` (21 fórmulas de hook com nota), `/yt-retention` (lê o CSV de retenção), `/yt-package` (título e thumb juntos), `/yt-viral` (outliers) | 147 issues abertas e sem commits desde set/2026. Usar como referência de método |
| [AgriciDaniel/claude-youtube](https://github.com/agricidaniel/claude-youtube) | 895 | MIT | `/youtube audit`, `ideate`, `script`, `thumbnail`, `seo` | Parado desde abr/2026 |
| [remotion-dev/skills](https://github.com/remotion-dev/skills) | 8,2k | sem licença declarada | Skills oficiais do Remotion para criar composições de vídeo com agente | Confirmar a licença antes de usar; o Remotion tem termos próprios para empresas |
| [hassancs91/claude-faceless-shorts-creator](https://github.com/hassancs91/claude-faceless-shorts-creator) | 409 | MIT | 5 skills de Claude Code: roteiro em batidas, QA quadro a quadro, design de som | Focado em Shorts e ElevenLabs |
| [publora/skills](https://github.com/publora/skills) | 72 | MIT | Agendar publicações em várias redes via MCP | Serviço externo; fora do escopo do MVP |
| [vlaloban/youtube-knowledge](https://github.com/vlaloban/youtube-knowledge) | 1 | MIT | Transcrições, busca por tema e mineração de canais | Muito novo e pouco usado |

## 3. Ferramentas parecidas (não são skills, mas servem ao mesmo fim)

| Projeto | ⭐ | Licença | Uso |
|---|---|---|---|
| [sansan0/TrendRadar](https://github.com/sansan0/TrendRadar) | 63,9k | **GPL-3.0** | Monitor de tendências em várias plataformas, com RSS, busca, servidor MCP e alertas. Foco em plataformas chinesas. GPL: usar como serviço separado, sem copiar código |
| [pandich93/youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) | 48 | MIT | Pesquisa de nicho e outliers com MCP, API e Postgres. Ver [03-repositorios](03-repositorios.md) |

## 4. Como cada skill entra no fluxo

```mermaid
flowchart LR
  subgraph CI[Content Intelligence]
    L30[last30days] --> TR[Topic Research]
    SMR[social-media-research-skills] --> TR
    NF[youtube-niche-finder MCP] --> TR
    TR --> DR[deep-research]
  end
  subgraph NI[Narrative Intelligence]
    DR --> YS[yt-script: hooks com nota]
    YS --> YP[yt-package: título + thumb]
  end
  subgraph LL[Learning Loop]
    YR[yt-retention: CSV de retenção] --> TR
    YR --> YS
  end
```

## 5. Política de adoção

1. Rodar a `/verificar-skill` e registrar o veredito em `docs/verificacoes/<skill>.md` (pasta a criar).
2. Instalar **no escopo do projeto**, não no escopo global, quando possível.
3. Preferir skills **sem chave de API paga** no MVP.
4. Tratar as fórmulas das skills (hooks, retenção) como `HYPOTHESIS` até que um experimento no canal confirme.
