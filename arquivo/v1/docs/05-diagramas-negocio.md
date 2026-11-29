# 05 · Diagramas de atividade — negócio

Diagramas em Mermaid. As raias (swimlanes) aparecem como `subgraph`.

## 1. Ciclo de negócio de ponta a ponta

Cada cor indica quem executa o passo: 🟪 **Editor (você)** · 🟩 **Tríade** · 🟧 **YouTube** · 🟦 **Receita**.

```mermaid
flowchart TD
  E1["Definir nicho e ângulo"]:::ed --> E2["Escrever channel bible"]:::ed
  E2 --> T1["Sugerir temas com score de oportunidade"]:::tr
  T1 --> E3["Escolher tema do lote"]:::ed
  E3 --> T2["Pesquisar + claim ledger"]:::tr
  T2 --> E4{"Pesquisa sólida?"}:::ed
  E4 -->|não| T2
  E4 -->|sim| T3["Estratégia narrativa + roteiro"]:::tr
  T3 --> E5{"Aprovar roteiro<br/>+ humanInsight?"}:::ed
  E5 -->|revisar| T3
  E5 -->|sim| T4["Produzir: voz, visuais, montagem, legendas"]:::tr
  T4 --> T5["QC técnico + conformidade"]:::tr
  T5 --> E6{"Aprovar vídeo final?"}:::ed
  E6 -->|revisar| T4
  E6 -->|sim| T6["Upload privado + metadados"]:::tr
  T6 --> E7["Publicar no Studio + Test & Compare"]:::ed
  E7 --> Y1["Distribuir: busca, sugeridos, home"]:::yt
  Y1 --> Y2["Medir satisfação e watch time"]:::yt
  Y2 --> T7["Coletar métricas 48h/7d/28d<br/>+ mapa de retenção"]:::tr
  T7 --> Y3{"Elegível ao YPP?"}:::yt
  Y3 -->|sim| Y4["AdSense"]:::yt
  Y3 -->|não| E8
  Y4 --> E8{"Continuar, ajustar<br/>ou pivotar?"}:::ed
  E8 -->|continuar| T1
  E8 -->|pivotar| E1
  E8 -->|diversificar| R0["Receitas complementares"]:::rc
  R0 --> R1["Afiliados honestos"]:::rc
  R0 --> R2["Produto próprio / newsletter"]:::rc
  R0 --> R3["Tríade como produto"]:::rc

  classDef ed fill:#f3e8ff,stroke:#7e22ce,color:#3b0764
  classDef tr fill:#dcfce7,stroke:#15803d,color:#052e16
  classDef yt fill:#ffedd5,stroke:#c2410c,color:#431407
  classDef rc fill:#dbeafe,stroke:#1d4ed8,color:#172554
```

O mesmo ciclo visto por raias (quem fala com quem):

```mermaid
sequenceDiagram
  actor E as Editor
  participant T as Tríade
  participant Y as YouTube
  participant R as Receita
  E->>T: nicho, ângulo e channel bible
  T->>E: temas com score de oportunidade
  E->>T: tema escolhido
  T->>E: pesquisa + claim ledger
  E->>T: pesquisa aprovada
  T->>E: estratégia + roteiro
  E->>T: roteiro aprovado + humanInsight
  T->>T: produção + QC + conformidade
  T->>E: vídeo + 2-3 títulos/thumbnails
  E->>T: vídeo aprovado
  T->>Y: upload privado
  E->>Y: publicar + Test & Compare
  Y->>T: métricas e retenção (48h/7d/28d)
  T->>E: relatório + hipóteses do playbook
  alt elegível ao YPP
    Y->>R: AdSense
  end
  E->>R: afiliados / produto (opcional)
  E->>T: próximo lote (continuar, ajustar ou pivotar)
```

## 2. Validação de nicho (portão G0)

```mermaid
flowchart TD
  A(["Início: hipótese de nicho"]) --> B["Listar 20-50 canais do nicho"]
  B --> C["Calcular outliers: views ÷ mediana dos últimos 20 vídeos"]
  C --> D{"Outliers ≥3x em ≥3 canais pequenos<br/>nos últimos 90 dias?"}
  D -->|não| X["Descartar ou trocar ângulo"] --> A
  D -->|sim| E["last30days: o que o público discute agora"]
  E --> F["Mapear saturação do FORMATO por idioma"]
  F --> G{"Dá para fazer 50 vídeos<br/>diferentes sem virar template?"}
  G -->|não| X
  G -->|sim| H{"Risco de política?<br/>saúde, finanças, infantil, persona"}
  H -->|alto| I["Redefinir como divulgação,<br/>sem aconselhamento"] --> G
  H -->|ok| J["Definir ângulo diferenciador"]
  J --> K["Escrever channel bible + 30 ideias"]
  K --> L{"G0 aprovado?"}
  L -->|não| X
  L -->|sim| M(["Fase 1"])
```

## 3. Produção editorial de um vídeo (visão de negócio)

```mermaid
flowchart TD
  S(["Tema escolhido"]) --> P["Pesquisa com fontes"]
  P --> PR{"Editor: pesquisa sólida?"}
  PR -->|não| P
  PR -->|sim| N["Estratégia: promessa, emoção, arco, mapa de retenção"]
  N --> R["Roteiro"]
  R --> AT{"Similar demais aos<br/>vídeos anteriores?"}
  AT -->|sim| R
  AT -->|não| RR{"Editor: aprova roteiro?"}
  RR -->|revisar| R
  RR -->|rejeitar| Z(["Arquivar tema"])
  RR -->|aprovar + humanInsight| PROD["Produção automática"]
  PROD --> QC{"QC + conformidade ok?"}
  QC -->|não| PROD
  QC -->|sim| PK["2-3 títulos + 2-3 thumbnails"]
  PK --> FV{"Editor: aprova vídeo?"}
  FV -->|não| PROD
  FV -->|sim| UP["Upload privado"]
  UP --> PUB["Editor publica no Studio<br/>+ Test & Compare"]
  PUB --> FIM(["Medir"])
```

## 4. Monetização e decisão de receita

```mermaid
flowchart TD
  A(["Canal publicando"]) --> B{"1.000 inscritos +<br/>horas exigidas?"}
  B -->|não| C["Seguir lotes + Learning Loop"]
  C --> D{"6 meses / 30 vídeos<br/>com trajetória ao YPP?"}
  D -->|sim| A
  D -->|não| E{"Pivotar?"}
  E -->|idioma/dublagem| F["Adicionar faixa de áudio EN"] --> A
  E -->|formato| G["Novo formato, mesmo canal"] --> A
  E -->|produto| H["Focar a Tríade como ferramenta"]
  B -->|sim| I["Solicitar YPP"]
  I --> J{"Aprovado?"}
  J -->|não| K["Ler motivo: inautêntico/reuso?<br/>Corrigir padrão de produção"] --> C
  J -->|sim| L["AdSense ativo"]
  L --> M["Avaliar receitas complementares"]
  M --> N["Afiliados de livros e cursos legítimos"]
  M --> O["Newsletter / produto que entrega o prometido"]
  N & O --> P{"Promessa verificável?<br/>CDC ok?"}
  P -->|não| Q["Não lançar"]
  P -->|sim| R(["Lançar e medir"])
```

## 5. Loop de aprendizado e decisão (G2/G3)

```mermaid
flowchart LR
  A["Vídeo publicado"] --> B["Snapshot 48h"]
  B --> C["Snapshot 7d"]
  C --> D["Snapshot 28d"]
  D --> E["Mapear quedas de retenção → cena/bloco"]
  E --> F["Comparar com hipóteses do playbook"]
  F --> G{"Amostra suficiente?"}
  G -->|não| H["Manter experimento"] --> A
  G -->|sim| I{"Hipótese confirmada?"}
  I -->|sim| J["Marcar VALIDATED_IN_CHANNEL"]
  I -->|não| K["Descartar / reformular"]
  J & K --> L["Atualizar playbook e score de temas"]
  L --> A
```
