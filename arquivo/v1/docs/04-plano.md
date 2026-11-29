# 04 · Plano

Cada fase termina num **portão de decisão** (ver [01-viabilidade §7](01-viabilidade.md#7-critérios-de-decisão-go--no-go)). Uma fase só começa depois que a anterior foi validada.

## Visão geral

```mermaid
flowchart LR
  F0[Fase 0<br/>Metodologia editorial<br/>sem código] --> G0{G0}
  G0 -->|go| F1[Fase 1<br/>Foundation]
  G0 -->|no-go| P0[Trocar nicho/ângulo]
  P0 --> F0
  F1 --> F2[Fase 2<br/>Primeiro vídeo]
  F2 --> G1{G1}
  G1 -->|go| F3[Fase 3<br/>Qualidade, conformidade<br/>e publicação]
  G1 -->|no-go| S1[Simplificar pipeline]
  S1 --> F2
  F3 --> G2{G2<br/>10 vídeos}
  G2 -->|go| F4[Fase 4<br/>Inteligência]
  G2 -->|ajustar| A2[Revisar hook/formato]
  A2 --> F3
  F4 --> G3{G3<br/>30 vídeos / 6 meses}
  G3 -->|go| F5[Fase 5<br/>Escala controlada]
  G3 -->|pivotar| PV[Idioma/formato ou<br/>Tríade como produto]
```

## Fase 0 · Metodologia editorial (atual, sem código)

| Entrega | Descrição |
|---|---|
| Nome e repositório | ✅ Tríade, com esta documentação |
| Plano de viabilidade | ✅ [01-viabilidade](01-viabilidade.md) |
| Skills e repositórios | ✅ [02](02-skills.md) e [03](03-repositorios.md) |
| Diagramas | ✅ [05](05-diagramas-negocio.md) e [06](06-diagramas-arquitetura.md) |
| Decisões em aberto | ⏳ Idioma (PT-BR, EN ou dublado), stack (Python ou Java), RAM do WSL |
| Análise de público | ✅ [08-publico](08-publico.md) |
| *Channel bible* | ⏳ Público (hipótese de [08-publico §3.1](08-publico.md#31-público-provável-do-nicho-de-psicologia-e-comportamento)), promessa, ângulo diferenciador, tom, temas proibidos |
| Playbook inicial | ⏳ Técnicas de retenção, cada uma com nível de evidência |
| Banco de 30 ideias | ⏳ Validadas por outliers em ≥3 canais pequenos (com last30days e niche-finder) |
| Verificação de skills | ⏳ `/verificar-skill` nas skills e repositórios escolhidos |

## Fase 1 · Foundation

Monólito Python (FastAPI), Postgres como banco e fila (Procrastinate), migrations, contratos Pydantic e JSON Schema, máquina de estados com transições testadas, execuções por etapa persistidas, health check dos provedores, Docker Compose, testes e README.
**Pronto quando:** `docker compose up` sobe tudo; é possível cadastrar um canal, criar um projeto, seguir um job fictício pelos estados (com retry, falha e reprocessamento) e ver o estado preservado depois de reiniciar.

## Fase 2 · Primeiro vídeo (sem publicar)

Pesquisa → estratégia → roteiro (com aprovação e `humanInsight`) → Kokoro → bancos de imagem com licença registrada → faster-whisper → FFmpeg → MP4.
**Pronto quando:** um vídeo de 8–10 min sai de ponta a ponta com ≤4 h de trabalho humano (G1).

## Fase 3 · Qualidade, conformidade e publicação

QC técnico (loudness, frames pretos, silêncio, sincronia, duplicatas), QC de conformidade (fontes, licenças, persona, táticas proibidas, flag de mídia sintética), anti-template, embalagem com variantes de título e thumbnail, aprovação final e upload privado via OAuth.
**Pronto quando:** 10 vídeos publicados manualmente a partir do upload privado (G2).

## Fase 4 · Inteligência

Coleta de métricas em 48 h, 7 dias e 28 dias; mapa de retenção por cena; tabela de experimentos; recomendação de temas; templates no Remotion.
**Pronto quando:** pelo menos uma hipótese do playbook passa a `VALIDATED_IN_CHANNEL` ou é descartada com dados (G3).

## Fase 5 · Escala controlada

Segundo canal com identidade realmente distinta, dublagem multi-idioma e mais workers. **Só se o G3 for positivo.**

## Decisões pendentes para você

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| D1 | Idioma do canal | PT-BR · EN · PT-BR com dublagem EN | PT-BR com dublagem (voz própria e RPM maior) — avaliar no G0. Ver [08-publico §3.2](08-publico.md#32-escolha-de-idioma-e-mercado-decisão-d1) |
| D2 | Stack | Python (monólito) · Java (Spring) + Python | Python, pela RAM e por ser uma linguagem só |
| D3 | RAM do WSL | Manter 7 GB · subir para 12–16 GB | Subir, se o host permitir |
| D4 | LLM do roteiro | Local (Ollama 8B) · API externa | API externa só no roteiro |
| D5 | Nicho | Psicologia e comportamento · outro | Psicologia como divulgação, sem aconselhamento clínico |
