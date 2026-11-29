# 03 · Pipeline e negócio

## 1. Visão do ciclo

```mermaid
flowchart LR
  R["1 · Radar<br/>outliers + tendências"] --> E{"Escolha do tema<br/>você ou automático"}
  E --> T["2 · Roteiro<br/>título · thumb · hook · roteiro"]
  T --> Q1{"Anti-cópia e<br/>regras OK?"}
  Q1 -->|não| T
  Q1 -->|sim| P["3 · Produção<br/>MoneyPrinterTurbo → MP4"]
  P --> Q2{"QC do vídeo OK?"}
  Q2 -->|não| P
  Q2 -->|sim| U["Upload privado"]
  U --> V{"Você assiste<br/>e publica?"}
  V -->|publica| M["Métricas<br/>48 h · 7 d · 28 d"]
  V -->|descarta| X(["Motivo registrado"])
  M --> L["Aprendizado<br/>ajusta o score"]
  L --> R
  X --> L
```

## 2. Entrada

Três modos, do mais automático ao mais controlado:

| Modo | Você passa | O sistema faz |
|---|---|---|
| **Automático** | nada | Radar escolhe o melhor tema do dia e o formato do outlier |
| **Sugestão** (padrão) | 1 clique entre 5 temas propostos | O resto |
| **Direto** | tema + "como vai ser" (ex.: "Dunning-Kruger com 3 exemplos de trabalho, tom irônico, fecha com pergunta") | Busca outliers do tema para escolher o formato e segue |

O campo "como vai ser" é o que mais diferencia o vídeo. No modo automático, o sistema gera um ângulo próprio e o registra.

## 3. Etapa 0 · Descoberta de nichos

O nicho não é escolhido no achismo: é o que tiver **mais outliers** (decisão D2). A Descoberta roda antes do Radar e de tempos em tempos (por exemplo, uma vez por mês).

1. **Varredura:** para cada nicho candidato (lista inicial de ~30: curiosidades, história, mistérios, espiritualidade, psicologia, true crime, ciência, natureza, biografias, e os que o [caso Ashtar](pesquisa/caso-ashtar-funil.md) mostrou rendendo para o público 50+: objetos de valor, carro, casa e organização…) e cada idioma (EN, ES, PT, DE, FR, …), busca vídeos recentes e os canais que os publicaram.
2. **Mede cada canal:** mediana de views dos últimos 20 vídeos e quantos vídeos passaram de 3x e de 5x essa mediana.
3. **Score do nicho** por idioma:

| Componente | Por quê |
|---|---|
| Densidade de outliers: % de vídeos ≥ 3x em canais pequenos (< 100 mil inscritos) | O formato funciona para quem está começando |
| Número de canais pequenos diferentes com outliers | Não é sorte de um canal só |
| Dá para fazer sem rosto e sem personalidade | Precisa caber na fábrica |
| RPM estimado do idioma | Inglês paga mais [V] |
| Saturação: quantos canais iguais publicam o mesmo formato | Menos concorrência |
| Risco de política: saúde, finanças, infantil, persona | Nicho de risco alto sai da lista |

4. **Saída:** ranking de nichos e, em cada um, os **canais mais outliers** para seguir. O admin clica em **Seguir nicho**: o sistema cria um rascunho de norte a partir do formato desses canais ([08 §5](08-aplicacao.md#5-norte-do-canal)) e os cadastra como canais de referência do Radar.

Cada busca na YouTube API custa 100 das 10 mil unidades diárias [V]. Por isso a Descoberta busca pelo **webgate** (SearXNG, sem custo de cota) e usa a API só para ler estatísticas em lote (1 unidade por até 50 vídeos ou canais).

## 4. Etapa 1 · Radar

**Roda todo dia, sozinho.**

1. **Canais de referência:** lista de canais do nicho (você define na Fase 0; o niche-finder sugere mais).
2. **Outliers:** para cada vídeo recente, `ratio = views ÷ mediana das views dos últimos 20 vídeos do canal`.
3. **Tendências:** last30days sobre os temas dos outliers e do nicho.
4. **Score** de cada candidato:

| Componente | Peso inicial [E] | Por quê |
|---|---|---|
| `ratio` do outlier (corte mínimo 3x; 5x+ forte) | 40% | Prova de que o formato funciona |
| Canal pequeno (< 100 mil inscritos) | 15% | O sucesso veio do formato, não da marca do canal |
| Recente (< 90 dias) | 10% | O interesse ainda está vivo |
| Sinal de tendência (last30days) | 20% | Assunto sendo discutido agora |
| Modelável sem rosto e sem personalidade | 10% | Dá para refazer num canal dark |
| Distância dos vídeos que o canal já fez | 5% | Evita repetição |

Os pesos são hipóteses: o Aprendizado recalibra com os resultados reais.

**Saída:** os 5 melhores temas do dia, cada um com o outlier de origem, o formato extraído, o score e o **idioma**.

### Idioma e canal de destino (decisão D1)

O vídeo sai **no idioma do outlier** e vai para o canal desse idioma dentro do mesmo nicho. Um outlier em inglês vira um vídeo em inglês no canal em inglês.

1. **Detectar o idioma do outlier:** campo `defaultAudioLanguage` do vídeo na YouTube API; se vazio, detectar pelo título, descrição e legenda. O país do canal (`snippet.country`, declarado pelo dono) fica guardado como informação.
2. **Procurar o canal:** existe canal conectado com esse **nicho + idioma**?
   - **Sim:** segue para o Roteiro.
   - **Não:** o candidato fica em `AGUARDANDO_CANAL` e aparece um **alerta** no painel: "3 outliers em inglês esperando um canal do nicho X". **Nenhum vídeo é produzido nem guardado**; fica só o registro leve do candidato (link, score, formato).
3. **Quando o canal for conectado,** os candidatos que esperavam voltam para a fila. Os que passaram de 14 dias esperando vão para `EXPIRADO`, porque o interesse do tema já pode ter passado [E].

> **Sobre "publicar no país":** no YouTube um canal não é publicado num país; o vídeo aparece no mundo todo e a audiência vem do idioma. Por isso o canal é identificado pelo **idioma**. Um canal em inglês atende EUA, Reino Unido, Canadá e Austrália; um em espanhol atende Espanha e América Latina.

```mermaid
flowchart TD
  O["Outlier encontrado"] --> L["Detectar idioma"]
  L --> C{"Canal conectado<br/>nicho + idioma?"}
  C -->|sim| R["Roteiro no idioma do outlier"]
  C -->|não| W["AGUARDANDO_CANAL<br/>sem produzir vídeo"]
  W --> AL["Alerta no painel:<br/>criar canal neste idioma"]
  AL --> N{"Canal conectado<br/>em até 14 dias?"}
  N -->|sim| R
  N -->|não| EX(["EXPIRADO"])
  R --> P["Produção e upload<br/>no canal do idioma"]
```

## 5. Etapa 2 · Roteiro

O LLM gratuito recebe o **formato** do outlier (não a transcrição) e o conhecimento das skills.

| Passo | Fonte de conhecimento |
|---|---|
| Extrair o formato: tipo de título, estrutura, ritmo, duração, tipo de hook | youtube-agent-skill (leitura de outliers) |
| 3 variantes de título + conceito de thumbnail | youtube-agent-skill, claude-youtube |
| Hook (primeiros 30 s) | 21 fórmulas da youtube-agent-skill |
| Roteiro em batidas com pontos de retenção | claude-faceless-shorts-creator e a [pesquisa](pesquisa/estrategias-canais-dark-youtube.md) |
| Fatos com fonte | LLM + busca; cada afirmação guarda a fonte |
| Tradução para revisão | Quando o vídeo não é em português, o painel mostra uma tradução do roteiro em PT-BR para o moderador conseguir revisar |

### Regras anti-cópia (bloqueiam o vídeo)

1. Similaridade do roteiro com a transcrição do outlier **acima do limite** → reescrever.
2. Similaridade com qualquer vídeo anterior do canal **acima do limite** → reescrever.
3. Mesma estrutura de abertura em 3 vídeos seguidos → mudar o hook.
4. Nenhuma frase, imagem ou narração de terceiros.

### Regras de conteúdo (bloqueiam o vídeo)

- Táticas proibidas: medo, urgência falsa, isca de clique, promessa de resultado.
- Sem conselho médico, psicológico clínico, financeiro ou jurídico.
- Título e thumbnail correspondem ao conteúdo.

## 6. Etapa 3 · Produção

1. **MoneyPrinterTurbo** recebe roteiro, termos de busca de imagem, voz e formato (longo 16:9 ou Short 9:16) e devolve o MP4.
2. **Variação obrigatória** entre vídeos: voz, música, estilo de legenda e ritmo de corte rodam numa lista, para não sair tudo igual.
3. **Thumbnail:** imagem + texto curto. Com SD no Kaggle, imagem própria; sem, frame do vídeo.
4. **QC do vídeo:** duração, áudio sem silêncio longo, sem tela preta, legenda sincronizada, imagens com licença registrada.
5. **Upload privado** com título, descrição, tags e flag de mídia sintética quando houver.

## 7. Aprendizado

| Quando | O que lê | O que muda |
|---|---|---|
| 48 h | CTR, views das primeiras horas | Peso do tipo de título e thumbnail |
| 7 dias | Retenção nos primeiros 30 s, duração média | Fórmulas de hook que funcionam |
| 28 dias | Views totais, inscritos ganhos | Pesos do score do Radar |
| A cada 10 vídeos | Idade, país, gênero do público | Hipótese de público ([06-publico](06-publico.md)) |

Também registra **por que você descartou** um vídeo, para o sistema parar de propor aquele tipo.

## 8. Ritmo

| Período | Vídeos por semana | Por quê |
|---|---|---|
| Primeiros 10 vídeos | 2–3 | Calibrar; volume alto no começo parece fábrica |
| Até o vídeo 30 | 3–5 | Se o G2 for positivo |
| Depois | até 1 por dia | Só se o G3 for positivo e sem aviso do YouTube |

## 9. Negócio: monetização

```mermaid
flowchart TD
  A["Canal publica"] --> B{"1.000 inscritos +<br/>4.000 h?"}
  B -->|não| C["Continuar e medir<br/>portões G2/G3"]
  C --> A
  B -->|sim| D["Pedir YPP"]
  D --> E{"Aprovado?"}
  E -->|sim| F["AdSense"]
  E -->|não: inautêntico| G["Corrigir variação e revisão<br/>reaplicar depois do prazo"]
  G --> A
  F --> H["Receita extra honesta<br/>afiliados de livros, newsletter"]
```
