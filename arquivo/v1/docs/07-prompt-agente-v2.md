# Projeto: Plataforma de Produção Assistida para Canais no YouTube (v2)

Atue como **Senior Software Architect e Senior AI Engineer**. Quero uma plataforma própria, local e de baixo custo, que **assista** a produção de vídeos sem rosto (faceless) no YouTube. Ela automatiza o trabalho mecânico, mas mantém a decisão editorial humana e o conteúdo original. Toda a orquestração deve ser feita em código: sem n8n, Make ou similares.

> **Princípio central.** Desde julho de 2025, o YouTube tira da monetização (YPP) canais com conteúdo "inautêntico". Em julho de 2026 ele esclareceu três categorias: (1) genérico ou repetitivo, com cara de template; (2) fórmulas emocionalmente manipulativas ou chocantes; (3) personas de IA que se apresentam como especialistas humanos em saúde, finanças, direito ou política. A punição vale para **o canal inteiro** e pode atingir canais ligados. Portanto, **o objetivo do sistema não é volume, é variedade e qualidade com escala controlada**. Toda decisão de arquitetura deve proteger isso.

---

## 0. Ambiente real (verifique antes de tudo)

Ambiente levantado em 28/11/2026. Confirme no início da execução e proponha ajustes:

| Recurso | Valor | Implicação |
|---|---|---|
| CPU | 12 vCPUs (WSL2) | OK para FFmpeg, faster-whisper em CPU e Kokoro |
| RAM | **~7 GB no WSL** | Não cabe JVM + broker + Postgres + Ollama + ComfyUI ao mesmo tempo. Sugira aumentar via `.wslconfig` se o host permitir |
| GPU | **RTX 2060, 6 GB VRAM** | LLM local de até ~8B (q4). SDXL só em modo low-VRAM. Flux fica inviável. **LLM e ComfyUI não rodam ao mesmo tempo** |
| Java | não instalado | — |
| FFmpeg | não instalado | Usar via Docker ou instalar |
| Python | 3.12 | — |
| Docker | 29.x | — |

**Regra:** os trabalhos de GPU (LLM local, geração de imagem, WhisperX) passam por **uma fila exclusiva com concorrência 1**, e o modelo é descarregado entre as etapas.

---

## 1. Objetivo

Automatizar o ciclo abaixo, com **portões humanos** nos pontos editoriais:

1. Descobrir temas e oportunidades (**Content Intelligence**).
2. Pesquisar e registrar fontes e evidências.
3. Definir a estratégia narrativa e escrever o roteiro (**Narrative Intelligence**).
4. 🧑 **Aprovar o roteiro**, com espaço obrigatório para a contribuição humana: ponto de vista, opinião, exemplos próprios.
5. Gerar narração, visuais, montagem e legendas (**Production Intelligence**).
6. Gerar a embalagem: 2 ou 3 títulos e 2 ou 3 thumbnails candidatas.
7. Rodar o controle de qualidade técnico **e** o de conformidade com as políticas.
8. 🧑 **Aprovar o vídeo final.**
9. Publicar (privado ou agendado) e marcar a divulgação de conteúdo sintético.
10. Coletar métricas e devolvê-las aos três motores (**Learning Loop**).

**Escopo operacional do MVP:** **um canal, um nicho, um idioma.** O modelo de dados já suporta vários canais, mas operar vários canais ligados ao mesmo dono aumenta o risco de desmonetização em cadeia. Expandir só depois de validar a metodologia.

---

## 2. Arquitetura: três motores + loop de aprendizado

```
┌──────────────────────┐   ┌──────────────────────┐   ┌──────────────────────┐
│ Content Intelligence │──▶│ Narrative Intelligence│──▶│ Production Intelligence│
│ temas, outliers,     │   │ estratégia emocional, │   │ voz, visuais, montagem,│
│ pesquisa, evidências │   │ hook, mapa de retenção│   │ legendas, thumb, render│
└──────────▲───────────┘   └──────────▲───────────┘   └──────────┬───────────┘
           │                          │                          │
           └──────────── Learning Loop (YouTube Analytics) ◀─────┘
```

### 2.1 Níveis de evidência (requisito de primeira classe)

Toda afirmação, técnica ou regra que o sistema usar recebe um **nível de evidência**, e esse nível fica salvo no banco:

| Nível | Significado | Exemplo |
|---|---|---|
| `SCIENTIFIC` | Pesquisa revisada por pares, com referência | Efeito da lacuna de curiosidade na atenção (citar o paper) |
| `PLATFORM_OFFICIAL` | Documentação ou declaração oficial do YouTube | O Test & Compare escolhe o vencedor por *watch time share*, não por CTR |
| `OBSERVED_PATTERN` | Padrão visto em canais e vídeos analisados | "Canais do nicho X cortam a cena a cada 3–5 s" |
| `HYPOTHESIS` | Ideia ainda não testada no próprio canal | "Hook com pergunta retém mais que hook com número" |
| `VALIDATED_IN_CHANNEL` | Hipótese confirmada por experimento no próprio canal | — |

- O **Research Agent** salva cada fato com esse nível e a URL da fonte (*claim ledger*).
- O **playbook de retenção** do canal é um conjunto de técnicas, cada uma com nível de evidência e experimentos associados. Técnicas de "guru" entram como `OBSERVED_PATTERN` ou `HYPOTHESIS`, nunca como verdade.
- O roteiro não pode afirmar como fato algo que esteja só em `HYPOTHESIS`.

### 2.2 Stack (otimizada para 7 GB de RAM)

**Recomendado: monólito modular em Python.** O AI Engine já é Python, então isso evita uma terceira linguagem.
- Python 3.12, FastAPI, SQLAlchemy 2 e Alembic (migrations), Pydantic v2 (contratos).
- PostgreSQL 16 como banco **e como fila de jobs**, com `SELECT … FOR UPDATE SKIP LOCKED` (ou a lib Procrastinate). Isso evita ter Redis ou RabbitMQ no MVP.
- Processos separados: `api` e `worker` (com uma fila `gpu` de concorrência 1 e uma fila `cpu`).
- FFmpeg para a renderização no MVP. **Remotion** (React/TS) entra na Fase 4, para templates animados.
- Arquivos no filesystem local, organizados por projeto. MinIO só se for necessário no futuro.
- Docker Compose para Postgres, API e worker. Ollama e ComfyUI ficam opcionais, em perfis separados.

**Alternativa, se você exigir Java:** Spring Boot 3 / Java 21 para orquestração e API, Flyway, e ainda Postgres como fila (JobRunr ou `SKIP LOCKED`), com o AI Engine em Python via FastAPI. Documente o custo de RAM extra.

Sem Kubernetes, sem microsserviços, sem broker no MVP.

### 2.3 Provedores por interface (trocáveis)

Interfaces `LLMProvider`, `TTSProvider`, `ImageProvider`, `StockMediaProvider`, `TranscriptionProvider`, `TrendSource`, `Publisher`. Cada uma tem uma implementação real, uma configuração por canal e um **health check**. Se um provedor não estiver configurado, o sistema deve **falhar com uma mensagem clara**, nunca simular.

**Atenção às licenças de uso comercial.** O agente deve verificar cada uma e registrar no `docs/licenses.md`:

| Componente | Situação de licença (confirmar) |
|---|---|
| Kokoro TTS | Apache-2.0, uso comercial OK |
| Piper | Motor MIT; **cada voz tem sua licença** |
| Coqui XTTS-v2 | **Licença não comercial**: não usar para canal monetizado |
| ElevenLabs | Uso comercial só em plano pago |
| SDXL | OpenRAIL++, uso comercial OK com restrições de uso |
| Flux.1-dev | **Não comercial**. Flux.1-schnell é Apache-2.0, mas pesado para 6 GB |
| Pexels / Pixabay | Uso comercial OK. Proibido revender o asset sem alteração |
| Wikimedia / Openverse | **Varia por arquivo** (CC-BY, CC-BY-SA, CC-BY-NC…). Bloquear NC/ND e gerar a atribuição automaticamente |
| Modelos LLM (Llama, Qwen, Gemma…) | Ler a licença de cada modelo |

**LLM:** um modelo local de 7–8B em 6 GB é razoável para classificar, resumir e extrair, mas fraco para roteiros longos em PT-BR. Deixe a etapa de roteiro configurável para um provedor externo (Claude, OpenAI) e documente o custo por vídeo.

---

## 3. Content Intelligence

### 3.1 Topic Research Agent
- **Fontes:** YouTube Data API (busca e estatísticas de canais e vídeos do nicho), Reddit API, Google Trends (não há API oficial: avaliar as alternativas e documentar), RSS e notícias do nicho, e Firecrawl como opcional.
- **Quotas da YouTube Data API:** por padrão são 10.000 unidades por dia; `search.list` custa 100 (cerca de 100 buscas por dia) e `videos.insert` custa cerca de 1.600. Implemente **cache e orçamento de quota** por dia, com métricas de consumo.
- **Score de outlier:** `views do vídeo ÷ mediana de views dos últimos 20 vídeos do canal`. Marcar a partir de 3x e destacar a partir de 5x. Considerar a idade do vídeo (views por dia).
- **Score de oportunidade** (ponderado e configurável): demanda (outliers em **vários** canais pequenos, não em um só), concorrência e saturação **do formato**, encaixe com o canal, risco de política, e se o tema "rende 50 vídeos diferentes".
- **Regra:** concorrentes servem para descobrir **temas e lacunas**. **É proibido** passar a transcrição de um concorrente ao Script Agent para reescrever ("modelagem" por paráfrase). Na pesquisa, quem copia e quem é copiado caem juntos nas ondas de desmonetização.

### 3.2 Research Agent
- Coletar fontes, extrair fatos com nível de evidência, registrar controvérsias e incertezas.
- Para temas de psicologia ou comportamento, priorizar meta-análises e revisões. Sinalizar a crise de replicação quando for relevante (por exemplo, *ego depletion* ou *power posing*).
- Gerar um `ResearchDocument` que um humano consegue revisar em 5 minutos.

---

## 4. Narrative Intelligence

### 4.1 Strategy Agent
Define, para cada vídeo: a promessa central, a emoção dominante (curiosidade, surpresa, empatia), o arco (problema → tensão → revelação → aplicação) e o **mapa de retenção** planejado, com os pontos de re-hook e onde cada promessa é cumprida.

### 4.2 Script Agent
- Estrutura: hook (primeiros 5–10 s, sem saudação) → promessa → blocos com loops abertos **que são fechados** → clímax → aplicação prática → fecho com teaser do próximo vídeo (CTA curto e contextual).
- Orçamento por palavras: cerca de 150 palavras por minuto em PT-BR (configurável por voz).
- Campo obrigatório `humanInsight`: a contribuição autoral do aprovador, incorporada ao roteiro. O texto da política fala em "*creator's original, authentic insights*".
- **Proibido:** urgência falsa, medo sobre saúde, promessas de cura, "comente X para ativar/proteger", diagnósticos, se apresentar como psicólogo, psiquiatra ou médico, e inventar estudos ou números.

### 4.3 Anti-template (requisito)
Antes de aprovar um roteiro, calcular a **similaridade** dele com os últimos N vídeos do canal: embeddings do roteiro, estrutura de blocos, padrão de título e template visual. Acima de um limite configurável, o roteiro volta como `NEEDS_REVISION`, com a explicação do que está repetido.

---

## 5. Production Intelligence

- **Voice Agent:** narração por bloco; voz, velocidade e pausas configuradas por canal; normalização de loudness com alvo de cerca de −14 LUFS; detecção de silêncio e clipping.
- **Visual Agent:** uma descrição visual por cena; busca em bancos de imagem com registro de **origem, autor, licença e URL** de cada asset; geração local opcional (ComfyUI SDXL low-VRAM); assets próprios.
- **Composition Agent:** montagem com FFmpeg (Ken Burns, transições, trilha com ducking, identidade visual do canal); legendas com faster-whisper e alinhamento por palavra (WhisperX opcional).
- **Packaging Agent:** 2–3 títulos e 2–3 thumbnails por vídeo, para o Test & Compare manual no Studio (o recurso não tem API). O texto da thumbnail complementa o título em vez de repeti-lo. **Título e thumbnail precisam corresponder ao conteúdo**, porque metadado enganoso viola política.

---

## 6. Quality Control (técnico + conformidade)

**Técnico (automático):** resolução, codec, duração, loudness, frames pretos (`blackdetect`), silêncio (`silencedetect`), sincronia entre legenda e áudio (WER do re-transcrito contra o roteiro), cenas e assets duplicados, assets ausentes, integridade do MP4, e relevância entre imagem e narração (CLIP ou um LLM com visão, opcional).

**Conformidade (automático + humano):**
- [ ] Toda afirmação factual tem fonte no *claim ledger*.
- [ ] Todo asset tem licença compatível e atribuição gerada.
- [ ] Nenhuma persona de especialista humano falso. Se o tema tocar em saúde mental, há aviso para procurar um profissional e nenhum conselho clínico.
- [ ] Similaridade com vídeos anteriores abaixo do limite.
- [ ] Título e thumbnail condizentes com o conteúdo.
- [ ] Divulgação de conteúdo sintético marcada quando houver imagem ou voz realista gerada por IA (verificar o campo atual da Data API, por exemplo `status.containsSyntheticMedia`).
- [ ] Nenhuma tática proibida (seção 4.2).
- [ ] Nada que explore público vulnerável: sem temas de medo, doença ou envelhecimento mirando idosos, e sem formato ou linguagem voltados a crianças (ver `docs/08-publico.md` §3.3).

A aprovação final é **sempre humana** no MVP.

---

## 7. Pipeline como máquina de estados

Status do projeto (persistido) e **execuções por etapa** (`PipelineStepExecution`), em entidades separadas:

```
CREATED → RESEARCHING → AWAITING_RESEARCH_REVIEW → STRATEGY → SCRIPTING
→ AWAITING_SCRIPT_REVIEW → VOICE → VISUALS → ASSEMBLING → PACKAGING
→ QUALITY_CHECK → AWAITING_FINAL_REVIEW → APPROVED → SCHEDULED/PUBLISHED → ANALYZING → DONE

Desvios: NEEDS_REVISION (volta para a etapa anterior, com comentário) · REJECTED · FAILED (com motivo) · CANCELLED
```

Cada etapa tem estado persistido, logs estruturados (JSON com `projectId`, `step` e `attempt`), retry com backoff, timeout, idempotência (chave = projeto + etapa + hash da entrada), histórico, reprocessamento individual e **invalidação em cascata**: reprocessar o roteiro invalida voz, visuais e montagem. As transições válidas ficam numa tabela explícita e testada.

---

## 8. Learning Loop

- Coletar métricas em **48 h, 7 dias e 28 dias**: views, tempo médio assistido, % visto, curva de retenção, inscritos ganhos, curtidas e descurtidas, comentários, origem do tráfego. Usar a **YouTube Analytics API** para a retenção (`elapsedVideoTimeRatio`) e a **Reporting API** para impressões e CTR; confirmar na documentação quais métricas cada uma oferece.
- **Mapear as quedas da curva de retenção para cenas e blocos do roteiro**, usando os timestamps das cenas. Esse é o principal recurso de aprendizado do sistema.
- Tabela `Experiment`: hipótese, variável, vídeos envolvidos, resultado e conclusão. Uma hipótese só vira `VALIDATED_IN_CHANNEL` com um número mínimo de amostras definido.
- Priorizar **satisfação e tempo assistido** sobre CTR, que é o critério que o próprio YouTube declara usar.
- **Demografia do público:** a cada 10 vídeos, coletar idade, gênero e país pela Analytics API (confirmar métricas e dimensões na documentação) e salvar em `AudienceSnapshot`. Comparar com `ChannelConfig.publicoAlvo`, que começa como `HYPOTHESIS`. Se a audiência majoritária for vulnerável (por exemplo, acima de 55 anos), gerar um alerta de revisão de tom e temas.

---

## 9. Modelo de dados (inicial)

`Channel`, `ChannelConfig` (nicho, idioma, `publicoAlvo` com nível de evidência — idade, país, interesses —, tom, voz, duração-alvo, frequência, template visual, limites de similaridade, provedores), `EditorialPlaybook`, `PlaybookTechnique` (com nível de evidência), `ContentTopic`, `OpportunityScore`, `ResearchDocument`, `ResearchSource`, `Claim` (texto, nível de evidência, fonte), `VideoProject`, `NarrativeStrategy`, `Script`, `ScriptSection`, `Scene`, `Asset` (origem, licença, autor, atribuição, hash), `AudioTrack`, `SubtitleTrack`, `PackagingVariant`, `RenderJob`, `QualityCheck` e `ComplianceCheck`, `ReviewDecision` (quem, quando, comentário, `humanInsight`), `PipelineStepExecution`, `Publication`, `VideoAnalyticsSnapshot`, `RetentionPoint`, `AudienceSnapshot` (idade, gênero, país, por período), `Experiment`, `ApiQuotaUsage`.

## 10. Contratos

JSON Schema versionado (`schemaVersion`) gerado a partir dos modelos Pydantic e validado na entrada e na saída de cada etapa. Exemplo de cena:

```json
{
  "schemaVersion": "1.0",
  "sceneId": "scene-001",
  "sectionId": "sec-02",
  "narration": "Texto narrado nesta cena.",
  "estimatedDurationSeconds": 12,
  "claims": ["claim-014"],
  "visual": {
    "type": "stock_video",
    "description": "Descrição do conteúdo visual",
    "searchTerms": ["termo 1", "termo 2"],
    "assetId": null
  },
  "captions": { "enabled": true },
  "retention": { "role": "re_hook", "openLoopId": "loop-2" }
}
```

## 11. API

REST com OpenAPI: CRUD de canal e configuração; temas e scores; iniciar projeto; status, logs e erros por etapa; aprovar, rejeitar ou pedir revisão (com comentário e `humanInsight`); reprocessar etapa; assets e licenças; publicações; métricas e experimentos; consumo de quota. Interface web só depois.

---

## 12. Fases

**Fase 0: Metodologia editorial (documento, sem código)**
Para o nicho escolhido (sugestão: psicologia e comportamento humano, **como divulgação, não como aconselhamento clínico**), escrever a *channel bible*: público, promessa do canal, ângulo diferenciador em relação aos canais de slideshow do nicho, tom, playbook inicial com níveis de evidência, lista de temas proibidos e regras de conformidade.

**Fase 1: Foundation**
Repositório, Docker Compose (Postgres, API, worker), migrations, contratos, fila de jobs no Postgres, máquina de estados com transições testadas, logs e execuções persistidas, health checks dos provedores (reportando "não configurado"), `.env.example`, testes unitários e de integração (Testcontainers), README.
**Critério de sucesso:** com `docker compose up`, cadastrar um canal, criar um projeto, acompanhar um job fictício de ponta a ponta pelos estados com retry, falha e reprocessamento, e ver tudo persistido depois de reiniciar.

**Fase 2: Primeiro vídeo (sem publicar)**
Pesquisa → roteiro (com aprovação) → Kokoro → bancos de imagem com licenças → faster-whisper → FFmpeg → MP4.

**Fase 3: Qualidade, conformidade e publicação**
QC técnico e de conformidade, anti-template, embalagem, aprovação final, upload como **privado** via Data API com OAuth.
> Projetos de API **não auditados** pelo Google só conseguem publicar vídeos como privados. Para publicar como público ou agendado pela API, é preciso passar pela auditoria de compliance da API. Até lá: upload privado e publicação manual no Studio.

**Fase 4: Inteligência**
Coleta de analytics, mapa de retenção por cena, experimentos, recomendação de temas com base nos resultados, templates no Remotion.

**Fase 5: Escala (só se a Fase 4 mostrar resultado)**
Mais canais, com identidade e estratégia realmente distintas, e mais concorrência nos workers.

## 13. Regras de desenvolvimento

1. Analisar o ambiente e o hardware primeiro (seção 0) e propor ajustes.
2. Nada de integração fictícia: se o provedor não estiver configurado, retornar um erro claro.
3. Credenciais só em variáveis de ambiente; manter o `.env.example` atualizado.
4. SOLID, separação clara de módulos, interfaces para os provedores.
5. Testes em cada fase; corrigir até passar antes de seguir.
6. Nenhuma publicação automática sem aprovação humana.
7. Não avançar de fase sem validar a anterior.

## 14. Primeira tarefa

1. Verificar o ambiente e propor a arquitetura final (confirmar Python vs. Java comigo, com o custo de RAM de cada opção).
2. Estrutura de diretórios.
3. Módulos e responsabilidades.
4. Modelo de dados inicial.
5. Contratos JSON.
6. Plano de implementação executável.
7. Implementar **somente a Fase 1**, rodar os testes e corrigir.
8. Documentar como iniciar.
