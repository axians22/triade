# 05 · Plano

Cada fase termina num **portão de decisão**. Uma fase só começa depois que a anterior passou.

```mermaid
flowchart LR
  F0["Fase 0<br/>Preparação<br/>sem código"] --> G0{G0}
  G0 -->|go| F1["Fase 1<br/>Servidor + 1º vídeo"]
  G0 -->|no-go| A0["Trocar nicho<br/>ou resolver o canal"]
  A0 --> F0
  F1 --> G1{G1}
  G1 -->|go| F2["Fase 2<br/>Fábrica completa"]
  G1 -->|no-go| A1["Ajustar ferramenta<br/>ou provedor"]
  A1 --> F1
  F2 --> G2{"G2<br/>10 vídeos"}
  G2 -->|go| F3["Fase 3<br/>Aprendizado"]
  G2 -->|ajustar| A2["Rever hook e formato"]
  A2 --> F2
  F3 --> G3{"G3<br/>30 vídeos / 6 meses"}
  G3 -->|go| F4["Fase 4<br/>Mais ritmo"]
  G3 -->|pivotar| PV["Idioma ou nicho"]
```

## Fase 0 · Preparação

| Entrega | Situação |
|---|---|
| Documentação refeita para servidor, custo zero e automação | ✅ |
| Situação do canal anterior: desmonetizado ou encerrado ([01 §5.2](01-viabilidade.md#52-canal-encerrado-anteriormente)) | ⏳ preciso do texto do aviso |
| Decisões D1–D13 | ✅ |
| Norte do primeiro nicho ([08 §5](08-aplicacao.md#5-norte-do-canal)) | ⏳ |
| Pesquisa prévia (web) dos nichos e canais com mais outliers por idioma, para a lista inicial da Descoberta | ⏳ posso fazer agora |
| Caso Ashtar: funil e produtos do vendedor ([pesquisa](pesquisa/caso-ashtar-funil.md)) | ✅ |
| Caso Ashtar: canais do YouTube que levam a cada página | ⏳ opcional |
| Servidor com Coolify e pelo menos 8 GB de RAM | ⏳ você (pode ser depois: a Fase 1 começa local) |
| Repositório privado `triade` no GitHub | ⏳ você cria vazio; eu envio |
| Projeto novo no Google Cloud (login + YouTube API) | ⏳ você |
| Chaves gratuitas: YouTube Data API, Gemini (ou Groq), Pexels | ⏳ você |
| `/verificar-skill` em MoneyPrinterTurbo, niche-finder e last30days | ⏳ |

**G0:** canal liberado (§5.2), verificações sem bloqueio. A Fase 1 foi liberada em 29/11/2026.

### Aprendizados do caso Ashtar (29/11/2026)

O vídeo do Ashtar leva a um e-book de R$ 24 na Hotmart, e o mesmo domínio (contentebook.com) vende outros produtos em português, inglês e coreano, todos para pessoas de 50+ ([caso completo](pesquisa/caso-ashtar-funil.md)).

| Aprendizado | O que muda no plano |
|---|---|
| Um produto, vários idiomas, provavelmente vários canais | Confirma D1 (um canal por nicho + idioma) |
| Nichos que rendem para esse público: espiritualidade, joias e objetos de valor, carro, casa e organização | Entram na lista inicial de nichos candidatos da Descoberta |
| Receita principal no e-book, não no AdSense | Receita extra só depois do G3 e com produto honesto; o funil deles (urgência falsa, leitura fria, alvo idoso) segue bloqueado |
| Rede de canais por trás das páginas | Pesquisa opcional da Fase 0: achar os canais que levam a cada página e medir os outliers deles |

## Fase 1 · Servidor e primeiro vídeo (atual)

Servidor configurado com segurança; login com Google, papéis e admin copiados do scalex; conexão de um canal do YouTube (com nicho e idioma); norte do nicho; MoneyPrinterTurbo rodando em ARM; um vídeo gerado a partir de um tema escrito à mão.
**G1:** o MP4 sai pronto, em ≤ 30 min, sem custo, e você acharia aceitável publicá-lo.

## Fase 2 · Fábrica completa

webgate ligado por HTTPS (já separado e no Coolify), Descoberta de nichos, Radar (niche-finder + last30days + score + idioma + alerta de canal faltando), Roteiro (formato + prompts + anti-cópia + regras), Produção com variação e QC, upload privado, painel com estados e os 3 modos de entrada.
**G2:** 10 vídeos publicados; retenção nos primeiros 30 s e duração média subindo entre o 1º e o 2º lote de 5; nenhum aviso do YouTube.

## Fase 3 · Aprendizado

Métricas em 48 h, 7 e 28 dias; recalibração dos pesos do score; registro dos descartes; imagens próprias via Kaggle; Kokoro como segunda voz.
**G3:** trajetória realista até o YPP em 12 meses.

## Fase 4 · Mais ritmo

Até 1 vídeo por dia por canal, mais nichos e mais idiomas (um canal por nicho + idioma). **Só com G3 positivo e sem aviso.**

## Decisões

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| D1 | Idioma | ✅ **Decidido:** o do outlier, publicado no canal desse idioma; sem canal, alerta e nada é produzido ([03 §4](03-pipeline.md#idioma-e-canal-de-destino-decisão-d1)) | — |
| D2 | Nicho | ✅ **Decidido:** os nichos com mais outliers, medidos pela Descoberta ([03 §3](03-pipeline.md#3-etapa-0--descoberta-de-nichos)); nichos de risco alto (saúde, finanças, infantil) ficam fora | — |
| D3 | Grau de automação | ✅ **Decidido:** configurável em **Settings** pelo admin, por canal: Automático, Sugestão ou Direto. Padrão: Sugestão ([08 §7](08-aplicacao.md#7-settings)) | — |
| D4 | Formato | ✅ **Decidido:** configurável em **Settings** pelo admin e pelos moderadores, por canal: longo, Short ou os dois. Padrão: longo + Shorts de apoio | — |
| D5 | IA do roteiro | ✅ **Decidido:** configurável em **Settings** pelo admin, como no scalex: chave por provedor, modelo, ordem de reserva e botão de teste. Só provedores gratuitos | — |
| D6 | Stack | ✅ **Decidido:** a melhor para este caso — **TypeScript** (NestJS + React) na aplicação web e **Python** só na fábrica ([08 §1](08-aplicacao.md#1-stack-typescript-na-web-python-na-fábrica)) | — |
| D8 | Servidor | ✅ **Decidido:** qualquer servidor com **Coolify** (o atual, um maior ou um homelab depois). Mínimo: 4 vCPU, 8 GB de RAM, 100 GB de disco, x86 ou ARM. O desenvolvimento roda primeiro na máquina local, em Docker | — |
| D9 | Acesso ao painel | ✅ **Decidido:** pelo Coolify, com o domínio gratuito que ele gera (sslip.io) e HTTPS. O login com Google protege o painel | — |
| D10 | Idiomas dos canais | ✅ **Decidido:** inglês, português e espanhol primeiro, e qualquer outro em que aparecerem outliers (o painel avisa) | — |
| D11 | Voz | ✅ **Decidido:** Kokoro e Edge-TTS, escolhidos em **Settings** por canal | — |
| D12 | Admin | ✅ **Decidido:** definido em **Settings**. O primeiro admin entra com um código de instalação de uso único ([08 §3](08-aplicacao.md#3-papéis)) | — |
| D13 | Código | ✅ **Decidido:** repositório privado no GitHub; o Coolify faz o deploy a partir dele | — |
| D7 | Token do YouTube | ✅ **Decidido:** reconectar a cada 7 dias no início (o painel avisa); pedir a verificação do Google quando houver domínio e política de privacidade | — |
