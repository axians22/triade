# 02 · Ferramentas

O melhor das skills e repositórios levantados, escolhido por três critérios: **gratuito**, **roda num servidor sem GPU** e **licença que permite uso comercial**.

> **Nenhum item é instalado antes do `/verificar-skill`.** Estrelas e datas de atualização são de nov/2026.

## 1. Como uma "skill" roda num servidor sem pagar

As skills (last30days, youtube-agent-skill etc.) foram feitas para rodar dentro do Claude Code, que exige assinatura. No servidor elas entram de duas formas, sem agente pago:

| Forma | Como | Para quais |
|---|---|---|
| **Script** | O código Python da skill roda direto, chamado pela fila | last30days (o motor dela é um script Python) [C] |
| **Conhecimento** | As fórmulas e checklists da skill (licença MIT) viram instruções do prompt enviado ao LLM gratuito, com atribuição | youtube-agent-skill, claude-youtube, claude-faceless-shorts-creator |

## 2. O que entra

| Etapa | Ferramenta | ★ | Licença | Modo | Papel na Tríade |
|---|---|---|---|---|---|
| Radar · outliers | [pandich93/youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) | 48 | MIT | **dependência** | Mede views ÷ mediana do canal. Python, FastAPI, Postgres e MCP: a mesma stack da Tríade |
| Radar · outliers | [mrabr381/open-vidiq](https://github.com/mrabr381/open-vidiq) | 2 | MIT | referência | Lógica simples de outliers e palavras-chave, para comparar resultados |
| Radar · tendências | [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | 76,6k | MIT | **dependência (script)** | O que está sendo discutido nos últimos 30 dias. Só as fontes gratuitas: Reddit, YouTube, Hacker News, GitHub, Polymarket |
| Radar · tendências | [Dark2C/Viral-Faceless-Shorts-Generator](https://github.com/Dark2C/Viral-Faceless-Shorts-Generator) | 130 | **sem licença** | só ideia | Fluxo Google Trends → aprovação manual. Sem licença não se copia código: só a ideia |
| Roteiro · hook e embalagem | [Jakeschincariol/youtube-agent-skill](https://github.com/Jakeschincariol/youtube-agent-skill) | 7,9k | MIT | **conhecimento** | 21 fórmulas de hook, leitura de retenção, título + thumbnail, outliers. Parado desde set/2026 |
| Roteiro · ideias e SEO | [AgriciDaniel/claude-youtube](https://github.com/AgriciDaniel/claude-youtube) | 895 | MIT | conhecimento | Ideias, roteiro, thumbnail e SEO. Parado desde abr/2026 |
| Roteiro · batidas e QA | [hassancs91/claude-faceless-shorts-creator](https://github.com/hassancs91/claude-faceless-shorts-creator) | 409 | MIT | conhecimento | Roteiro em batidas e checklist de QA quadro a quadro (para Shorts) |
| Produção · vídeo pronto | [harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) | 146,1k | MIT | **dependência** | Tema + roteiro → MP4 com imagens, voz, legendas e música. Tem API REST e roda em Docker |
| Produção · imagens próprias | Stable Diffusion (SDXL) no Kaggle | — | CreativeML OpenRAIL++-M | opcional | Visual próprio, para não sair igual aos outros canais. Nunca Flux-dev (não comercial) |
| Produção · voz alternativa | Kokoro (Kokoro-FastAPI) | — | Apache-2.0 | opcional | Voz menos usada que a padrão do Edge-TTS; roda em CPU |
| Busca e leitura na web | **webgate** (projeto seu, `axians22/webgate`) | — | seu | **serviço compartilhado** | Busca gratuita (SearXNG) e leitura de páginas com proteção contra SSRF. Usos: (1) achar vídeos e canais na Descoberta e no Radar **sem gastar a cota** da YouTube API; (2) dar fontes às afirmações do roteiro, já que as IAs gratuitas não buscam na web; (3) complementar as tendências do last30days |
| Login, papéis e contas | scalex (projeto seu) | — | seu | **copiar** | Google Sign-In, admin/moderador, conexão OAuth e tokens cifrados ([08](08-aplicacao.md)) |
| Fila e estados | [procrastinate-org/procrastinate](https://github.com/procrastinate-org/procrastinate) | 1,5k | MIT | referência | Fila sobre Postgres. Com a API em NestJS (D6), a fila fica numa tabela do Postgres, como no socialgate |
| Roteiro · LLM | API gratuita (Gemini, Groq, OpenRouter `:free`) | — | termos do provedor | **dependência** | Escreve título, hook e roteiro [C] |

## 3. O que ficou de fora e por quê

| Ferramenta | Motivo |
|---|---|
| ScrapeCreators/social-media-research-skills | Exige API paga |
| sansan0/TrendRadar | Foco em plataformas chinesas; GPL-3.0 |
| remotion-dev/skills e Remotion | Licença das skills não declarada; Remotion tem licença própria para empresas. O MoneyPrinterTurbo já monta o vídeo |
| Hailuo, Lovart, MiniMax Audio | Pagos (só créditos de teste) |
| Hedra | Pago e avatar de IA = risco de política |
| Edits | Gratuito, mas é app de celular; não roda no servidor |
| XTTS, Flux-dev | Licença não comercial |
| Ollama com LLM local | Sem GPU no servidor, um LLM de 8B em CPU é lento e fraco em PT-BR |

## 4. Verificação antes de instalar

Ordem: `/verificar-skill` em **MoneyPrinterTurbo**, **youtube-niche-finder** e **last30days** (as três dependências de código de terceiros). As skills usadas só como conhecimento também passam pela verificação, porque o texto delas vira prompt.
