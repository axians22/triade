# 03 · Repositórios GitHub

Estrelas, licença e último push conferidos em 28/11/2026.

**Modo de uso:**
- 🧱 **Dependência**: usar como biblioteca ou serviço.
- 📖 **Referência**: estudar o código e a arquitetura, sem copiar.
- ⛔ **Evitar**: licença incompatível ou risco alto.

> Repositório **sem licença declarada** está, por padrão, com **todos os direitos reservados**. Dá para ler, mas não para copiar código.

## 1. Content Intelligence (temas, outliers, tendências)

| Repo | ⭐ | Licença | Último push | Modo | Nota |
|---|---|---|---|---|---|
| [pandich93/youtube-niche-finder](https://github.com/pandich93/youtube-niche-finder) | 48 | MIT | nov/2026 | 🧱/📖 | **O mais alinhado à nossa stack**: Python, FastAPI, Postgres, worker e MCP em cima da YouTube Data API |
| [mrabr381/open-vidiq](https://github.com/mrabr381/open-vidiq) | 2 | MIT | nov/2026 | 📖 | CLI de outliers, velocidade, palavras-chave e padrões de título. Bom para entender a lógica |
| [theograe/open-outlier](https://github.com/theograe/open-outlier) | 1 | MIT | jul/2026 | 📖 | Buscador de outliers em TypeScript, local |
| [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | 76,6k | MIT | nov/2026 | 🧱 | Pesquisa social (ver [02-skills](02-skills.md)) |
| [sansan0/TrendRadar](https://github.com/sansan0/TrendRadar) | 63,9k | GPL-3.0 | nov/2026 | 📖/serviço separado | Agregador de tendências com MCP. GPL: não incorporar o código |
| [Dark2C/Viral-Faceless-Shorts-Generator](https://github.com/Dark2C/Viral-Faceless-Shorts-Generator) | 130 | **sem licença** | mai/2026 | 📖 | Temas do Google Trends via Puppeteer, com aprovação manual do roteiro |

## 2. Orquestração e estado

| Repo | ⭐ | Licença | Modo | Nota |
|---|---|---|---|---|
| [procrastinate-org/procrastinate](https://github.com/procrastinate-org/procrastinate) | 1,5k | MIT | 🧱 | Fila de tarefas sobre PostgreSQL, com retry, locks, tarefas periódicas e integração com FastAPI. **Dispensa Redis e RabbitMQ** |

## 3. Voz, transcrição e legendas

| Repo | ⭐ | Licença | Modo | Nota |
|---|---|---|---|---|
| [remsky/Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) | 5,7k | Apache-2.0 | 🧱 | Kokoro em Docker (CPU ou GPU), API compatível com OpenAI e **timestamps para legendas**. Tem vozes PT-BR |
| [SYSTRAN/faster-whisper](https://github.com/SYSTRAN/faster-whisper) | 27,1k | MIT | 🧱 | Transcrição rápida em CPU |
| [m-bain/whisperX](https://github.com/m-bain/whisperX) | 26,1k | BSD-2 | 🧱 | Alinhamento palavra por palavra |
| Coqui XTTS-v2 | — | **CPML, não comercial** | ⛔ | Não usar em canal monetizado |

## 4. Montagem e renderização

| Repo | ⭐ | Licença | Último push | Modo | Nota |
|---|---|---|---|---|---|
| [harry0703/MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) | 146,1k | MIT | nov/2026 | 📖 | Fluxo completo tema → vídeo. Referência para busca de imagens, montagem e legendas. **Não usar como fábrica em massa** |
| [itsPremkumar/Automated-Video-Generator](https://github.com/itsPremkumar/Automated-Video-Generator) | 149 | MIT | nov/2026 | 📖 | Remotion com Kokoro, Pexels, Openverse e Wikimedia, MCP com "modo seguro". Boa referência de **registro de licenças CC** |
| [hassancs91/claude-faceless-shorts-creator](https://github.com/hassancs91/claude-faceless-shorts-creator) | 409 | MIT | ago/2026 | 📖 | Remotion, roteiro em batidas e QA visual quadro a quadro |
| [gyoridavid/short-video-maker](https://github.com/gyoridavid/short-video-maker) | 1,5k | MIT | jun/2025 | 📖 | API REST e MCP com Remotion e Kokoro. **Parado desde 2025** |
| [remotion-dev/remotion](https://github.com/remotion-dev/remotion) | — | Remotion License | — | 🧱 (Fase 4) | Grátis para pessoa física e empresa pequena; licença paga acima de certo porte |
| FFmpeg | — | LGPL/GPL | — | 🧱 | Usar o binário via Docker no MVP |

## 5. Publicação e métricas

| Repo | ⭐ | Licença | Modo | Nota |
|---|---|---|---|---|
| [digitalsamba/claude-code-video-toolkit](https://github.com/digitalsamba/claude-code-video-toolkit) | 2,8k | MIT | 📖/🧱 | `tools/youtube_upload.py`: OAuth Desktop, token salvo, upload privado por padrão, agendamento, modo de validação |
| google-api-python-client (oficial) | — | Apache-2.0 | 🧱 | Data API, Analytics API e Reporting API |

## 6. Referências de arquitetura

| Repo | ⭐ | Licença | Modo | Nota |
|---|---|---|---|---|
| [collij22/yt-faceless-automation](https://github.com/collij22/yt-faceless-automation) | 9 | **sem licença** | 📖 | 8 fases com subagentes do Claude e MCP do Firecrawl. Usa n8n (fora do que queremos). Bom mapa de fases |
| [sasharun/awesome-faceless](https://github.com/sasharun/awesome-faceless) | — | — | 📖 | Lista com mais de 100 ferramentas e as regras do YPP |

## 7. Mapa: componente da Tríade → repositório

```mermaid
flowchart TB
  subgraph Content
    A1[Topic Research] -.-> R1[youtube-niche-finder]
    A1 -.-> R2[last30days]
    A2[Research Agent] -.-> R3[deep-research / Firecrawl]
  end
  subgraph Orquestração
    O1[Jobs + estados] -.-> R4[procrastinate + Postgres]
  end
  subgraph Production
    P1[Voice] -.-> R5[Kokoro-FastAPI]
    P2[Legendas] -.-> R6[faster-whisper / whisperX]
    P3[Montagem] -.-> R7[FFmpeg - ref. MoneyPrinterTurbo]
    P4[Templates animados] -.-> R8[Remotion - Fase 4]
    P5[Publicação] -.-> R9[google-api-python-client - ref. youtube_upload.py]
  end
  subgraph Learning
    L1[Analytics + retenção] -.-> R10[YouTube Analytics/Reporting API - ref. yt-retention]
  end
```

## 8. Próximos passos de avaliação (sem código)

1. Ler a arquitetura do **youtube-niche-finder** e decidir entre usá-lo como serviço via MCP ou só como referência.
2. Confirmar que o **Kokoro-FastAPI** tem vozes PT-BR com qualidade aceitável. Ouvir amostras, sem instalar.
3. Confirmar a licença do `remotion-dev/skills` e os termos do Remotion.
4. Rodar a `/verificar-skill` em cada item marcado 🧱 antes de qualquer instalação.
