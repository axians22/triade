# 01 · Viabilidade

> Marcações: **[V]** verificado, **[G]** guru, **[A]** autorrelato, **[E]** estimativa nossa, **[C]** precisa confirmar. Os limites de planos gratuitos mudam com frequência: tudo marcado [C] deve ser conferido antes da Fase 1.

## 1. Pergunta

> Dá para gerar, **sem gastar nada** e **num servidor**, vídeos que modelam outliers, passam nas regras de monetização do YouTube e chegam ao YPP em até 12 meses?

## 2. Custo zero: onde cada coisa roda

| Peça | Onde roda | Custo | Limite |
|---|---|---|---|
| Servidor principal | Servidor próprio com **Coolify** (D8); Oracle Cloud Always Free é uma opção gratuita | US$ 0 a custo do servidor | Mínimo 4 vCPU, 8 GB RAM, 100 GB; o servidor atual talvez precise de mais memória |
| Banco e fila | PostgreSQL no próprio servidor | US$ 0 | |
| Roteiro (LLM) | Cota gratuita de API: Gemini, Groq ou modelos `:free` do OpenRouter | US$ 0 | Limite de pedidos por minuto e por dia; algumas cotas gratuitas usam seus dados para treino [C] |
| Imagens e vídeos de fundo | Pexels, Pixabay (API gratuita) | US$ 0 | Limite de pedidos por hora [C] |
| Imagens próprias (opcional) | Stable Diffusion (SDXL) no **Kaggle**, em lote | US$ 0 | ~30 h de GPU por semana [C] |
| Voz | Edge-TTS (padrão do MoneyPrinterTurbo) ou Kokoro em CPU | US$ 0 | Edge-TTS é um serviço da Microsoft sem garantia; Kokoro é local e estável |
| Legendas e montagem | MoneyPrinterTurbo (faster-whisper + FFmpeg) | US$ 0 | Em CPU: vários minutos por vídeo [E] |
| Dados do YouTube | YouTube Data API | US$ 0 | 10.000 unidades/dia; `search.list` = 100; `videos.insert` ≈ 1.600 [V] |
| Tendências | last30days (fontes gratuitas: Reddit, YouTube, Hacker News, GitHub, Polymarket) | US$ 0 | X exige cookies; TikTok/Instagram exigem API paga, então ficam de fora |

**Com o webgate** ([08 §1.1](08-aplicacao.md#11-webgate-serviço-separado-compartilhado)), as buscas saem do SearXNG e não gastam a cota; ela fica para leituras baratas e uploads.

**O que a cota da YouTube API permite por dia, sem o webgate** [E]: ~3 uploads (≈ 4.800 unidades) + ~40 buscas (≈ 4.000) + leituras de vídeos e métricas no resto. Uploads limitam a produção a **~3 vídeos por dia**, o que já é mais do que o recomendado no início.

**Tempo de produção em CPU** [E]: 10–30 min por vídeo longo. Com uma fila, dá 20+ vídeos por dia. O gargalo é a cota da API e o cuidado com repetição, não a máquina.

## 3. Mercado

| Fator | Situação | Fonte |
|---|---|---|
| Outliers como método | É o método central dos canais dark que crescem: achar formato que estourou em canal pequeno e modelar | [G]/[A] |
| RPM mediano (vídeo longo) | ~US$2,30 (amostra de 300 canais); Educação/Ciência ~US$10,22 | [V] |
| RPM por país | EUA US$4,70 · Reino Unido US$3,36 · Portugal US$0,25 · México US$0,23 | [V] |
| Concentração | Os 10% de canais do topo ficam com 58% da receita | [V] |
| Público de conteúdo de IA sem rosto | Coreia do Sul, Paquistão, EUA, Espanha, Egito, **Brasil** (4º em inscritos), Índia | [V] Kapwing |
| Saturação | Milhares de canais usam as mesmas ferramentas gratuitas (inclusive o MoneyPrinterTurbo). Vídeo com voz e visual padrão sai igual aos deles | [A] |

Detalhes de público em [06-publico](06-publico.md).

## 4. Receita e barreira de entrada

- **YPP hoje:** 1.000 inscritos + 4.000 horas de exibição em 12 meses [V].
- **A partir de 01/02/2027 (novos canais):** 8.000 horas ou 20 milhões de views em Shorts [A][C].
- **Referência dura:** o teste da Kapwing com canal de IA levou 157 dias e 60 vídeos para chegar a 1.000 inscritos, com 37 horas de exibição e **US$0** [V].

| Cenário (após o YPP, 8 vídeos longos/mês) | Views/mês | RPM | AdSense/mês |
|---|---|---|---|
| Pessimista | não monetiza em 12 meses | — | US$ 0 |
| Base PT-BR | 50 mil | US$0,50–1,50 | US$25–75 [E] |
| Base EN | 50 mil | US$2–4 | US$100–200 [E] |
| Otimista EN | 500 mil | US$3–5 | US$1.500–2.500 [E] |

Como o custo é zero, qualquer receita é lucro. O risco não é perder dinheiro, é **perder o canal** e o tempo investido.

## 5. Regras e riscos

### 5.1 Regras do YouTube que afetam uma fábrica automática

| Regra | Como a Tríade atende |
|---|---|
| Conteúdo inautêntico, repetitivo ou em série (jul/2025) [V] | Checagem anti-repetição entre vídeos do canal; variação obrigatória de estrutura, voz e visual |
| Conteúdo reutilizado de terceiros [V] | Nunca usa texto, narração ou imagem de outro canal; checagem de similaridade com a transcrição da fonte |
| Fórmulas emocionalmente manipulativas (jul/2026) [V] | Lista de táticas proibidas no roteiro (medo, urgência falsa, isca) |
| Persona de IA em saúde, finanças, direito, política (jul/2026) [V] | Sem avatar, sem especialista inventado, sem conselho |
| Divulgação de conteúdo sintético realista [V] | Flag automática no upload quando houver imagem realista gerada por IA |
| Metadados enganosos [V] | Checagem: título e thumbnail precisam corresponder ao conteúdo |
| Público vulnerável (crianças, idosos) | Regras de [06-publico](06-publico.md) |

### 5.2 Canal encerrado anteriormente

> ⚠️ **Se o seu canal anterior foi encerrado (terminated)** — e não só desmonetizado — os Termos do YouTube proíbem criar, possuir ou usar outros canais. Canais novos ligados à mesma pessoa costumam ser derrubados também, por "evasão de encerramento" [V]. Antes de qualquer canal novo: confirme no aviso se foi **desmonetização** (dá para reaplicar ao YPP depois de um prazo [C]) ou **encerramento** (só recurso). Mande o texto do aviso que eu analiso.

### 5.3 Riscos

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| Desmonetização por "inautêntico" | **Alta** | Alto | Anti-repetição, variação, você aprova antes de publicar, ritmo baixo no início |
| Canal novo derrubado por evasão | ? | Crítico | Ver §5.2 antes de tudo |
| Cotas gratuitas mudam ou acabam | Média | Médio | Interface de provedor trocável; pelo menos 2 provedores de LLM configurados |
| Servidor cai, fica pequeno ou precisa trocar | Média | Médio | Backup diário do Postgres; tudo em Docker para subir em outro lugar |
| MoneyPrinterTurbo não roda em ARM | Média | Médio | Testar na Fase 1; alternativa: montar a imagem Docker para ARM [C] |
| Vídeos iguais aos de outros canais que usam as mesmas ferramentas | Alta | Alto | Voz alternativa (Kokoro), imagens próprias (SD), estrutura variada |
| Token do YouTube expira em 7 dias (app OAuth em modo Teste) | **Certa** | Médio | Painel avisa antes de expirar; verificar o app no Google depois ([08 §4.2](08-aplicacao.md#42-conectar-um-canal)) |
| Vários canais parecidos vistos como spam | Média | Crítico | Nicho e norte diferentes por canal; nunca reaproveitar vídeo entre canais |
| Skill ou repositório malicioso | Média | Alto | `/verificar-skill` antes de instalar qualquer coisa |
| Servidor invadido | Baixa | Alto | Só chave SSH, firewall fechado, painel atrás de túnel/senha, segredos em `.env` |

## 6. Veredito preliminar

- **Tecnicamente viável** com custo zero, num servidor gratuito, sem GPU fixa.
- **Financeiramente sem risco de gasto**, mas receita incerta; o teste da Kapwing mostra que pode demorar e render US$0.
- **O risco real é de política.** Uma fábrica sem variedade e sem revisão é exatamente o que o YouTube derruba. A Tríade só faz sentido com as salvaguardas da §5.

**Recomendação:** resolver a §5.2, então seguir para a Fase 0 ([05-plano](05-plano.md)).
