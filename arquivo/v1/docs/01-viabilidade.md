# 01 · Plano de viabilidade

> Os números deste documento vêm da [pesquisa](pesquisa/estrategias-canais-dark-youtube.md), e cada um traz o tipo de fonte: **[V]** verificado, **[G]** guru ou vendedor, **[A]** autorrelato, **[E]** estimativa nossa. Antes de tomar uma decisão, reveja as fontes.

## 1. Pergunta de viabilidade

> Com o hardware atual e custo quase zero, dá para produzir vídeos **originais** de psicologia e comportamento que (a) passem nas regras de monetização do YouTube, (b) cheguem ao YPP em até 12 meses e (c) gerem receita que pague o tempo investido?

## 2. Viabilidade de mercado

| Fator | Situação | Fonte |
|---|---|---|
| Demanda pelo nicho | "Psicologia" aparece como nicho "super em alta" nas listas BR de 2026 | [G] |
| Saturação | Há muitos canais de slideshow com voz de IA em psicologia, o que pede um ângulo próprio | [G]/[A] |
| Audiência por idioma | Inglês tem 1 bilhão+ de falantes e RPM maior; português tem ~215 milhões, RPM menor e menos concorrência no formato | [G] |
| RPM mediano real (vídeo longo) | ~US$2,30 numa amostra de 300 canais; Educação/Ciência ~US$10,22 | [V] (AIR Media-Tech) |
| RPM por país | EUA US$4,70 · Reino Unido US$3,36 · Portugal US$0,25 · México US$0,23 | [V] agregador |
| Concentração | Os 10% de canais do topo ficam com 58% da receita | [V] |
| Quem mais assiste a conteúdo de IA sem rosto | Coreia do Sul, Paquistão, EUA, Espanha, Egito, **Brasil** (4º em inscritos) e Índia | [V] Kapwing |
| Faixas de idade mais expostas | Crianças (Shorts de brainrot) e pessoas acima de 55–60 anos (espiritualidade e saúde); sem dados para 20–50 anos | [V] |

Detalhes do público e as regras éticas estão em [08-publico](08-publico.md).

**Leitura:** a demanda existe, mas o mercado é concentrado e saturado de conteúdo genérico. **O diferencial precisa estar no conteúdo** (rigor, ângulo, voz própria), não na automação.

## 3. Viabilidade técnica

| Recurso | Disponível | Suficiente? |
|---|---|---|
| CPU 12 vCPU | ✅ | Sim, para FFmpeg, faster-whisper e Kokoro |
| RAM ~7 GB (WSL) | ⚠️ | Só com monólito Python e Postgres como fila. Recomendado subir para 12–16 GB via `.wslconfig`, se o host permitir |
| GPU RTX 2060, 6 GB | ⚠️ | LLM de até ~8B, SDXL em low-VRAM e um trabalho de GPU por vez |
| Docker | ✅ | Sim |
| FFmpeg, Java | ❌ | FFmpeg via Docker. Java é desnecessário com a stack recomendada |

Todos os componentes têm alternativa open source madura (ver [03-repositorios](03-repositorios.md)). **O ponto fraco é a qualidade de um LLM local de 8B para roteiros longos em PT-BR.** A saída é usar uma API externa só na etapa de roteiro.

**Limites externos:**
- A YouTube Data API tem cota de 10.000 unidades por dia. `search.list` custa 100 (cerca de 100 buscas por dia) e `videos.insert` custa cerca de 1.600 [V].
- Um app sem auditoria do Google só publica vídeos como privados, então a publicação é manual [V].

## 4. Viabilidade financeira

### 4.1 Custos mensais (estimativa)

| Item | Custo | Observação |
|---|---|---|
| Software (stack open source) | US$ 0 | |
| LLM externo para roteiro (opcional) | centavos a ~US$1 por vídeo [E] | Calcular com a tabela de preços vigente do provedor |
| TTS premium (opcional) | US$0 (Kokoro) ou plano pago ElevenLabs | Uso comercial do ElevenLabs só em plano pago |
| Bancos de imagem | US$ 0 | Pexels e Pixabay são gratuitos |
| Energia e máquina | marginal | |
| **Tempo humano** | **2–4 h por vídeo** [E] | Revisão, contribuição autoral e aprovação. **É o custo principal** |

### 4.2 Barreira de entrada

- **YPP hoje:** 1.000 inscritos e 4.000 horas de exibição em 12 meses [V].
- **A partir de 01/02/2027, para novos canais:** 8.000 horas ou 20 milhões de views em Shorts. A fonte é secundária e precisa ser confirmada no blog do YouTube [A].
- **Referência:** o teste controlado da Kapwing levou 157 dias e 60 vídeos para chegar a 1.000 inscritos, com só 37 horas de exibição e **US$0** de receita [V]. Shorts não levam ao YPP por horas.

### 4.3 Cenários de receita (depois do YPP, 8 vídeos longos por mês)

| Cenário | Views/mês | RPM | AdSense/mês | Fonte do RPM |
|---|---|---|---|---|
| Pessimista | não monetiza em 12 meses | — | US$ 0 | Kapwing [V] |
| Base PT-BR | 50 mil | US$0,50–1,50 | **US$25–75** | [A]/[E] |
| Base EN | 50 mil | US$2–4 | **US$100–200** | [V]/[E] |
| Otimista EN | 500 mil | US$3–5 | **US$1.500–2.500** | [V]/[E] |

**Conclusão financeira:** o AdSense sozinho **não paga o tempo** nos cenários base. A viabilidade depende de pelo menos um destes fatores:
1. **Idioma e audiência de RPM alto** (inglês, ou dublagem multi-idioma no mesmo canal, recurso oficial do YouTube).
2. **Receita fora do AdSense e honesta:** afiliados de livros ou cursos de psicologia legítimos, newsletter, produto próprio que entregue o que promete.
3. **A plataforma como produto:** a própria Tríade, com conformidade e níveis de evidência, pode valer mais como ferramenta (SaaS ou consultoria) do que um canal isolado. [E]

## 5. Viabilidade regulatória e de política

| Regra | Como a Tríade atende |
|---|---|
| Conteúdo inautêntico ou repetitivo (jul/2025) [V] | Alarme anti-template, contribuição humana obrigatória, variedade de formato |
| Fórmulas emocionalmente manipulativas (jul/2026) [V] | Lista de táticas proibidas no roteiro e checagem de conformidade |
| Persona de IA em saúde, finanças, direito ou política (jul/2026) [V] | Sem especialista falso; psicologia como divulgação, com aviso para procurar um profissional |
| Divulgação de conteúdo sintético [V] | Flag no upload quando houver mídia realista gerada por IA |
| Metadados enganosos [V] | Checagem de correspondência entre título, thumbnail e conteúdo |
| Exploração de público vulnerável (idosos, crianças) | Regras éticas de público em [08-publico §3.3](08-publico.md#33-regras-éticas-de-público-obrigatórias) e bloqueio no QC de conformidade |
| Direitos autorais e licenças | Registro de licença por asset; bloqueio de NC/ND |
| CDC (se houver venda de produto) | Sem promessa de resultado; produto entrega o que anuncia |

## 6. Riscos

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| Demora ou fracasso em chegar ao YPP | Alta | Alto | Portões de decisão (seção 7), começar por inglês ou dublagem, receita alternativa |
| Desmonetização por "inautêntico" | Média | Alto | Anti-template, contribuição humana, um canal só |
| Mudança de regra do YPP em 2027 | Média | Médio | Confirmar a fonte e recalcular os cenários |
| Qualidade fraca do LLM local em PT-BR | Alta | Médio | API externa só no roteiro |
| Falta de RAM | Alta | Médio | Monólito, Postgres como fila, `.wslconfig` |
| Licença incompatível (XTTS, Flux-dev) | Média | Alto | Tabela de licenças e bloqueio no QC |
| Sequestro da conta (cookies) | Baixa | Alto | 2FA com chave física, OAuth com escopo mínimo, sem extensões suspeitas |
| Skill ou repositório de terceiros malicioso | Média | Alto | `/verificar-skill` antes de instalar qualquer coisa |
| Tempo humano maior que o esperado | Alta | Médio | Medir horas por vídeo desde o primeiro vídeo |

## 7. Critérios de decisão (go / no-go)

Os limites abaixo são **hipóteses** (`HYPOTHESIS`) para calibrar. Não são benchmarks oficiais.

| Portão | Quando | Seguir se… | Senão |
|---|---|---|---|
| **G0** | Fim da Fase 0 | *Channel bible* pronta, 30 ideias **distintas**, outliers do formato em ≥3 canais pequenos | Trocar nicho ou ângulo |
| **G1** | Fim da Fase 2 | Vídeo completo gerado localmente em ≤4 h de trabalho humano | Simplificar o pipeline ou rever a stack |
| **G2** | 10 vídeos publicados | Retenção nos primeiros 30 s e AVD subindo entre os lotes | Revisar hook e formato com o mapa de retenção |
| **G3** | 30 vídeos ou 6 meses | Trajetória realista até o YPP em 12 meses | Pivotar idioma ou formato, ou focar a Tríade como produto |

## 8. Veredito preliminar

- **Tecnicamente viável** no hardware atual, com a stack enxuta.
- **Financeiramente incerto:** depende de idioma, ângulo e receitas fora do AdSense.
- **Regulatoriamente viável** só com as salvaguardas da seção 5, que são justamente o diferencial do projeto.

**Recomendação:** seguir para a Fase 0 (metodologia editorial, sem código) e decidir no G0.
