# 06 · Diagramas — arquitetura

Stack recomendada (decisão D2 pendente): **monólito modular em Python + PostgreSQL como banco e fila**. Detalhes em [07-prompt-agente-v2](07-prompt-agente-v2.md).

## 1. Componentes

```mermaid
flowchart TB
  U["👤 Editor<br/>REST / OpenAPI"] --> API

  subgraph App["Monólito Python (Docker)"]
    API["api — FastAPI"]
    subgraph Workers["worker (Procrastinate)"]
      QCPU["fila cpu"]
      QGPU["fila gpu · concorrência 1"]
    end
    subgraph Motores
      CI["Content Intelligence<br/>Topic Research · Research"]
      NI["Narrative Intelligence<br/>Strategy · Script · Anti-template"]
      PI["Production Intelligence<br/>Voice · Visual · Composition · Packaging"]
      QC["Quality + Compliance"]
      LL["Learning Loop"]
    end
    PORTS["Interfaces de provedores<br/>LLM · TTS · Image · Stock · STT · Trend · Publisher"]
  end

  DB[("PostgreSQL<br/>dados + fila + estados")]
  FS[("Filesystem<br/>assets por projeto")]

  API --> DB
  Workers --> DB
  Workers --> Motores
  Motores --> PORTS
  Motores --> FS

  PORTS --> OL["Ollama local"]
  PORTS --> EXT["LLM externo (roteiro)"]
  PORTS --> KK["Kokoro-FastAPI"]
  PORTS --> FW["faster-whisper / whisperX"]
  PORTS --> CU["ComfyUI (opcional)"]
  PORTS --> STK["Pexels · Pixabay · Wikimedia · Openverse"]
  PORTS --> FF["FFmpeg"]
  PORTS --> YT["YouTube Data / Analytics / Reporting API"]
  PORTS --> L30["last30days · niche-finder (MCP)"]
```

## 2. Pipeline técnico (atividade)

```mermaid
flowchart TD
  START(["POST /projects"]) --> V0["Validar contrato de entrada"]
  V0 --> R["RESEARCHING<br/>fila cpu"]
  R --> RG{"Aprovação humana<br/>da pesquisa"}
  RG -->|revisar| R
  RG -->|ok| ST["STRATEGY"]
  ST --> SC["SCRIPTING<br/>LLM externo ou local"]
  SC --> SIM{"Similaridade &lt; limite?"}
  SIM -->|não| SC
  SIM -->|sim| SG{"Aprovação humana<br/>do roteiro + humanInsight"}
  SG -->|revisar| SC
  SG -->|ok| PAR

  subgraph PAR["Produção — paralelo onde possível"]
    direction LR
    VO["VOICE<br/>Kokoro · fila gpu/cpu"]
    VI["VISUALS<br/>stock + licença · ComfyUI fila gpu"]
  end

  PAR --> AS["ASSEMBLING<br/>FFmpeg + legendas"]
  AS --> PK["PACKAGING<br/>títulos + thumbnails"]
  PK --> Q["QUALITY_CHECK<br/>técnico + conformidade"]
  Q -->|falhou| FIX{"Falha recuperável?"}
  FIX -->|sim| AS
  FIX -->|não| FAIL(["FAILED + motivo"])
  Q -->|ok| FG{"Aprovação humana final"}
  FG -->|revisar| PAR
  FG -->|ok| UP["Upload privado<br/>+ flag mídia sintética"]
  UP --> AN["ANALYZING<br/>tarefas periódicas 48h/7d/28d"]
  AN --> DONE(["DONE"])
```

## 3. Máquina de estados do projeto

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> RESEARCHING
  RESEARCHING --> AWAITING_RESEARCH_REVIEW
  AWAITING_RESEARCH_REVIEW --> STRATEGY: aprovado
  AWAITING_RESEARCH_REVIEW --> RESEARCHING: revisar
  STRATEGY --> SCRIPTING
  SCRIPTING --> AWAITING_SCRIPT_REVIEW
  AWAITING_SCRIPT_REVIEW --> VOICE: aprovado
  AWAITING_SCRIPT_REVIEW --> SCRIPTING: NEEDS_REVISION
  VOICE --> VISUALS
  VISUALS --> ASSEMBLING
  ASSEMBLING --> PACKAGING
  PACKAGING --> QUALITY_CHECK
  QUALITY_CHECK --> AWAITING_FINAL_REVIEW: ok
  QUALITY_CHECK --> ASSEMBLING: falha recuperável
  AWAITING_FINAL_REVIEW --> APPROVED: aprovado
  AWAITING_FINAL_REVIEW --> VOICE: NEEDS_REVISION
  APPROVED --> PUBLISHED: upload privado + publicação manual
  PUBLISHED --> ANALYZING
  ANALYZING --> DONE
  DONE --> [*]

  RESEARCHING --> FAILED
  SCRIPTING --> FAILED
  VOICE --> FAILED
  VISUALS --> FAILED
  ASSEMBLING --> FAILED
  FAILED --> RESEARCHING: reprocessar etapa
  AWAITING_SCRIPT_REVIEW --> REJECTED
  AWAITING_FINAL_REVIEW --> REJECTED
  REJECTED --> [*]
  CREATED --> CANCELLED
  CANCELLED --> [*]
```

> Reprocessar uma etapa **invalida em cascata** as etapas seguintes. Exemplo: reprocessar `SCRIPTING` invalida voz, visuais e montagem.

## 4. Execução de uma etapa (sequência)

```mermaid
sequenceDiagram
  autonumber
  participant W as Worker
  participant DB as PostgreSQL
  participant M as Motor (ex. Voice)
  participant P as Provedor (ex. Kokoro)
  participant FS as Filesystem

  W->>DB: pegar job (FOR UPDATE SKIP LOCKED)
  W->>DB: criar PipelineStepExecution (attempt n, idempotency key)
  alt chave já concluída
    W->>DB: marcar como no-op (idempotente)
  else nova execução
    W->>M: executar(contrato validado)
    M->>P: health check
    alt provedor não configurado
      M-->>W: erro claro "não configurado"
      W->>DB: FAILED (sem retry)
    else ok
      M->>P: gerar (timeout)
      P-->>M: resultado
      M->>FS: salvar artefato + hash
      M-->>W: contrato de saída
      W->>W: validar contrato de saída
      W->>DB: SUCCEEDED + transição de estado
    end
  end
  opt erro transitório
    W->>DB: agendar retry com backoff
  end
```

## 5. Quality Control e conformidade (atividade)

```mermaid
flowchart TD
  A(["MP4 + metadados"]) --> T1["ffprobe: resolução, codec, duração"]
  T1 --> T2["Loudness ≈ -14 LUFS"]
  T2 --> T3["blackdetect / silencedetect"]
  T3 --> T4["Re-transcrever → WER vs roteiro"]
  T4 --> T5["Cenas/assets duplicados (hash)"]
  T5 --> C1{"Toda afirmação tem fonte<br/>no claim ledger?"}
  C1 -->|não| F["Reprovar com relatório"]
  C1 -->|sim| C2{"Todo asset com licença<br/>compatível + atribuição?"}
  C2 -->|não| F
  C2 -->|sim| C3{"Persona de especialista falso<br/>ou conselho clínico?"}
  C3 -->|sim| F
  C3 -->|não| C4{"Táticas proibidas?<br/>medo, urgência falsa, isca"}
  C4 -->|sim| F
  C4 -->|não| C5{"Título/thumb condizem<br/>com o conteúdo?"}
  C5 -->|não| F
  C5 -->|sim| C6["Definir flag de mídia sintética"]
  C6 --> OK(["Pronto para revisão humana"])
```

## 6. Fluxo de dados do Learning Loop

```mermaid
flowchart LR
  YA["YouTube Analytics API<br/>retenção: elapsedVideoTimeRatio"] --> S[("VideoAnalyticsSnapshot<br/>RetentionPoint")]
  YR["YouTube Reporting API<br/>impressões, CTR"] --> S
  YD["YouTube Analytics API<br/>demografia: idade, gênero, país"] --> AUD[("AudienceSnapshot")]
  AUD --> CFG["ChannelConfig.publicoAlvo<br/>hipótese → validado"]
  AUD --> CMP["Compliance: público vulnerável?"]
  SC[("Scene timestamps")] --> MAP["Mapear queda → cena/bloco"]
  S --> MAP
  MAP --> EXP[("Experiment")]
  EXP --> PB[("PlaybookTechnique<br/>nível de evidência")]
  PB --> NI["Narrative Intelligence"]
  EXP --> CI["Content Intelligence<br/>score de oportunidade"]
```

## 7. Implantação local (Docker Compose)

```mermaid
flowchart LR
  subgraph Host["WSL2 · 7 GB RAM · RTX 2060 6 GB"]
    subgraph Compose["docker compose"]
      PG[("postgres")]
      API["api"]
      WK["worker"]
      KO["kokoro-fastapi<br/>perfil: voz"]
      OLL["ollama<br/>perfil: llm-local"]
      CUI["comfyui<br/>perfil: imagem"]
    end
    VOL[("./data<br/>assets")]
  end
  API --- PG
  WK --- PG
  WK --- KO
  WK -.-> OLL
  WK -.-> CUI
  WK --- VOL
  note["ollama e comfyui não sobem juntos<br/>(VRAM 6 GB)"] -.- OLL
```
