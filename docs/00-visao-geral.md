# 00 · Visão geral

## Problema

Fazer um vídeo dark à mão leva horas: achar o tema, escrever, buscar imagens, narrar, legendar, montar, fazer thumbnail. As ferramentas que automatizam isso são pagas (Hailuo, Lovart, MiniMax, Hedra) ou geram vídeos genéricos, iguais aos de milhares de outros canais, que o YouTube desmonetiza.

## Proposta

Um servidor gratuito que roda sozinho, todo dia:

1. **Radar:** mede os outliers do nicho (views ÷ mediana do canal) e cruza com o que está sendo discutido nos últimos 30 dias.
2. **Roteiro:** pega o formato que funcionou e escreve um vídeo novo, com título, thumbnail, hook e roteiro próprios.
3. **Produção:** gera o MP4 pronto e envia ao YouTube como privado.
4. **Aprendizado:** 48 h, 7 e 28 dias depois, lê as métricas e ajusta o Radar.

## O que é automático e o que não é

| Passo | Automático? | Por quê |
|---|---|---|
| Achar outliers e tendências | ✅ | |
| Escolher o tema | ✅ ou você | Por padrão o sistema propõe 5 por dia e você escolhe com um clique. Pode ser 100% automático (decisão D3) |
| Título, thumbnail, roteiro | ✅ | |
| Checagem anti-cópia e de regras | ✅ | |
| Vídeo pronto (MP4) | ✅ | |
| Envio ao YouTube | ✅ como **privado** | App sem auditoria do Google só envia vídeos privados [V] |
| **Publicar** | **você, 1 clique** | Mesma limitação. Também é a última chance de barrar um vídeo ruim |

**Seu trabalho por vídeo:** escolher o tema (opcional) e assistir antes de publicar. Meta: **≤ 10 minutos** [E].

## Dentro da aplicação

- **Login com Google** e papéis **admin** e **moderador**, copiados do scalex.
- **Canais do YouTube conectados** por OAuth, cada um com seu **norte**: a linha editorial que todos os vídeos do canal seguem.
- **Nicho pelos dados:** a Descoberta mede quais nichos e canais têm mais outliers; o admin escolhe quais seguir.
- **Idioma do outlier:** cada vídeo sai no idioma do outlier e vai para o canal desse idioma; se o canal não existir, a aplicação avisa e não produz nada.
- Detalhes em [08-aplicacao](08-aplicacao.md).

## Princípios

1. **Custo zero.** Só software gratuito e cotas gratuitas. Nenhuma assinatura.
2. **Tudo no servidor.** Nada roda na sua máquina. Você usa pelo navegador.
3. **Formato sim, conteúdo não.** Copia estrutura de outlier, nunca texto, imagem ou narração de outro canal.
4. **Cada vídeo diferente.** Variação obrigatória de formato, voz, visual e estrutura entre vídeos.
5. **Nada de persona falsa.** Sem avatar de IA, sem "especialista" inventado, sem conselho médico ou financeiro.
6. **Medir antes de escalar.** Volume só aumenta quando os portões de decisão ([05-plano](05-plano.md)) mostram resultado.

## Fora do escopo

- Ferramentas pagas ou com créditos de teste (Hailuo, Lovart, MiniMax Audio, Hedra).
- Avatar falante (risco de política, ver [01 §5](01-viabilidade.md#5-regras-e-riscos)).
- Rede de vários canais iguais.
- Reupload ou compilação de vídeos de terceiros.

## Glossário

| Termo | Significado |
|---|---|
| **Outlier** | Vídeo com views muito acima da mediana do próprio canal (3x = bom, 5x+ = forte) |
| **Modelagem** | Reaproveitar o formato de um outlier num vídeo original |
| **Mediana do canal** | Mediana de views dos últimos 10–20 vídeos |
| **Portão (G0–G3)** | Ponto de decisão: seguir, ajustar ou parar |
| **Privado** | Vídeo enviado mas invisível até você publicar |
