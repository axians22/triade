# 04 · Arquitetura

Tudo roda num servidor só, gerenciado pelo **Coolify** (D8): o atual, um maior ou um homelab depois. Mínimo: 4 vCPU, 8 GB de RAM, 100 GB de disco, x86 ou ARM. O Coolify puxa o código do GitHub privado, sobe os containers e dá um domínio gratuito (sslip.io) com HTTPS (D9). Você acessa pelo navegador, com login do Google. Login, papéis e conexão de canais seguem o scalex ([08-aplicacao](08-aplicacao.md)). GPU só emprestada, no Kaggle, para imagens próprias (opcional).

## 1. Componentes

```mermaid
flowchart TB
  VC["👤 Você<br/>navegador"] -->|"HTTPS via Coolify"| PAINEL

  subgraph SRV["Servidor com Coolify · Docker"]
    PAINEL["painel React + API NestJS<br/>login Google · admin · moderador"]
    WK["worker<br/>fila no Postgres"]
    CH["canais do YouTube<br/>tokens cifrados · norte"]
    PG[("PostgreSQL<br/>dados · fila · estados")]
    subgraph RADAR["1 · Radar"]
      NF["youtube-niche-finder<br/>outliers"]
      L30["last30days<br/>tendências"]
    end
    subgraph ROT["2 · Roteiro"]
      FMT["extrator de formato"]
      ESC["escritor<br/>prompts com conhecimento das skills"]
      AC["anti-cópia<br/>+ regras"]
    end
    subgraph PROD["3 · Produção"]
      MPT["MoneyPrinterTurbo<br/>API REST"]
      KOK["Kokoro<br/>voz opcional"]
      QC["QC do vídeo"]
    end
    DISK[("disco<br/>vídeos e assets")]
  end

  PAINEL --> PG
  PAINEL --> CH
  CH --> PG
  WK --> PG
  WK --> RADAR
  WK --> ROT
  WK --> PROD
  PROD --> DISK

  NF --> YTD["YouTube Data API<br/>só leituras em lote e upload"]
  RADAR -->|"busca vídeos e canais<br/>sem gastar cota"| WGT["webgate<br/>serviço compartilhado · SearXNG"]
  ESC -->|"fontes do roteiro"| WGT
  L30 --> SOC["Reddit · YouTube · HN<br/>GitHub · Polymarket"]
  ESC --> LLM["LLM gratuito<br/>Gemini · Groq · OpenRouter"]
  MPT --> STK["Pexels · Pixabay"]
  MPT --> TTS["Edge-TTS"]
  WK -.->|"lote opcional"| KAG["Kaggle GPU<br/>Stable Diffusion"]
  QC --> CH
  CH --> UP["YouTube Data API<br/>upload privado"]
  CH -.->|"OAuth"| GO["Google"]
  WK --> YTA["YouTube Analytics API<br/>métricas"]
```

## 2. Implantação

```mermaid
flowchart LR
  subgraph Oracle["Servidor com Coolify · mín. 4 vCPU · 8 GB · 100 GB"]
    subgraph Compose["docker compose"]
      api["api NestJS + painel React"]
      worker["worker"]
      pg[("postgres")]
      mpt["moneyprinterturbo"]
      radar["radar (Python)"]
      kokoro["kokoro<br/>perfil: voz"]
    end
    vol[("./data")]
    bkp["backup diário<br/>pg_dump"]
  end
  you["Você"] -->|"HTTPS · domínio sslip.io do Coolify<br/>login com Google"| api
  api --- pg
  worker --- pg
  worker --- mpt
  worker --- radar
  worker -.- kokoro
  mpt --- vol
  pg --> bkp
  bkp -->|"cópia fora do servidor"| ext[("armazenamento gratuito externo")]
```

**Segurança do servidor:**
- Só login por chave SSH; senha desativada.
- Só as portas do Coolify (80/443) e o SSH abertos; banco e serviços internos sem porta pública.
- O painel é público no domínio sslip.io, mas nada abre sem login com Google e papel de admin ou moderador.
- O Google aceita o domínio sslip.io como origem do login e como endereço de retorno do OAuth [C]; para verificar o app (D7) será preciso um domínio próprio.
- Segredos (chaves de API, token OAuth do YouTube) num `.env` fora do Git.
- OAuth do YouTube com o menor escopo possível; conta Google com 2FA.

**Disco:** vídeos apagados do servidor 7 dias depois de publicados (o YouTube guarda o original). Mantém só metadados e roteiro.

## 3. Estados de um vídeo

```mermaid
stateDiagram-v2
  [*] --> PROPOSTO: Radar
  PROPOSTO --> AGUARDANDO_CANAL: sem canal no idioma
  AGUARDANDO_CANAL --> PROPOSTO: canal conectado
  AGUARDANDO_CANAL --> EXPIRADO: 14 dias
  EXPIRADO --> [*]
  PROPOSTO --> ESCOLHIDO: você ou automático
  PROPOSTO --> DESCARTADO
  ESCOLHIDO --> ROTEIRIZANDO
  ROTEIRIZANDO --> CHECANDO
  CHECANDO --> ROTEIRIZANDO: cópia ou regra violada
  CHECANDO --> PRODUZINDO: ok
  PRODUZINDO --> QC
  QC --> PRODUZINDO: falha recuperável
  QC --> FALHOU: falha definitiva
  QC --> ENVIADO_PRIVADO: ok
  ENVIADO_PRIVADO --> PUBLICADO: você publica
  ENVIADO_PRIVADO --> DESCARTADO: você descarta
  PUBLICADO --> MEDINDO
  MEDINDO --> CONCLUIDO: 28 dias
  FALHOU --> ROTEIRIZANDO: reprocessar
  DESCARTADO --> [*]
  CONCLUIDO --> [*]
```

Cada mudança de estado fica gravada no Postgres. Se o servidor reiniciar, o trabalho continua de onde parou. Cada etapa tem limite de tentativas; ao estourar, vai para `FALHOU` com o motivo.

## 4. Um dia de execução

```mermaid
sequenceDiagram
  autonumber
  participant C as Agendador
  participant R as Radar
  participant RT as Roteiro
  participant P as Produção
  participant Y as YouTube
  participant V as Você

  C->>R: 06:00 rodar Radar
  R->>Y: buscar vídeos dos canais de referência
  R->>R: calcular ratio, tendência e score
  R-->>V: 5 temas no painel
  V->>RT: escolhe 1 (ou automático às 09:00)
  RT->>RT: extrair formato, escrever, anti-cópia
  RT->>P: roteiro aprovado pelas regras
  P->>P: MoneyPrinterTurbo + variação + QC
  P->>Y: upload privado
  P-->>V: aviso: vídeo pronto
  V->>Y: assiste e publica
  C->>Y: 48 h / 7 d / 28 d ler métricas
```

## 5. Trocar de provedor sem reescrever

Cada serviço externo fica atrás de uma interface: **LLM**, **Voz**, **Imagens**, **Tendências**, **Outliers**, **Publicação**. Se uma cota gratuita acabar, troca-se só a configuração. Pelo menos 2 provedores de LLM ficam configurados, com troca automática quando um atinge o limite.
