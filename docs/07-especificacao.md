# 07 · Especificação para o agente que vai implementar

> Para usar na Fase 1. Até lá, **não escrever código**.

## Papel

Você vai implementar a Tríade: uma fábrica de vídeos faceless para o YouTube que roda inteira num servidor com Coolify (mín. 4 vCPU, 8 GB, sem GPU), com custo zero. Leia antes [00](00-visao-geral.md), [01](01-viabilidade.md), [02](02-ferramentas.md), [03](03-pipeline.md), [04](04-arquitetura.md) e [08](08-aplicacao.md).

## Restrições obrigatórias

1. **Custo zero.** Nenhum serviço pago. Só cotas gratuitas, e sempre com 2 provedores para LLM.
2. **Sem GPU no servidor.** Tudo em CPU; Stable Diffusion só em lote no Kaggle, e é opcional.
3. **x86 e ARM.** Toda imagem Docker precisa rodar em `linux/amd64` e `linux/arm64`, porque o servidor pode mudar (D8). Deploy pelo Coolify a partir do GitHub.
4. **Licenças.** Só MIT, Apache-2.0, BSD ou OpenRAIL com uso comercial. Bloquear NC/ND. Código sem licença não é copiado.
5. **Terceiros verificados.** Nenhuma dependência de terceiros entra sem `/verificar-skill`.
6. **Nunca publica sozinho.** Upload sempre como privado; publicar é ação do usuário.
7. **Segredos** só em `.env`, nunca no Git nem em log.

## Stack

| Camada | Escolha |
|---|---|
| API | NestJS 12 + TypeScript, a mesma do scalex ([08 §1](08-aplicacao.md#1-stack-typescript-na-web-python-na-fábrica)) |
| Cliente do YouTube | `googleapis` (Data API v3 e Analytics) |
| Settings e IA | Copiados do scalex: settings validado, chaves cifradas, provedores gratuitos compatíveis com OpenAI e ordem de reserva ([08 §7](08-aplicacao.md#7-settings)) |
| Painel | React 19 + Vite, a mesma do scalex |
| Login e papéis | Copiados do scalex: Google Sign-In, sessão em cookie, `admin` / `moderator` / `user` |
| Banco | PostgreSQL + Prisma 7 |
| Fila | Tabela de jobs no Postgres (`FOR UPDATE SKIP LOCKED`) com repetição, como o envio do socialgate |
| Canais do YouTube | Módulo no molde do socialgate: OAuth, tokens cifrados com AES-GCM, limite diário, estado do token |
| Radar | Container Python: youtube-niche-finder + last30days (script, só fontes gratuitas) |
| Produção | MoneyPrinterTurbo via API REST, em container próprio |
| Infra | Docker Compose no Coolify; domínio sslip.io com HTTPS |

**Copiar do scalex:** os arquivos listados em [08 §2](08-aplicacao.md#2-login-com-google-copiado-do-scalex), com os testes, sem segredos e sem o que é específico do scalex.

## Entidades

| Entidade | Campos principais |
|---|---|
| `YoutubeChannel` e `ChannelNorth` | ver [08 §6](08-aplicacao.md#6-entidades-novas): canal conectado e seu norte (nicho, idioma, narrador, estrutura, tom, temas proibidos, variações), com versão |
| `User`, `Session`, `AuditLog` | do scalex, mais o registro de quem fez o quê |
| `CanalReferencia` | id do YouTube, inscritos, mediana dos últimos 20 vídeos, atualizado_em |
| `Candidato` | vídeo de origem, nicho, **idioma** e país do outlier, `ratio`, sinal de tendência, score e seus componentes, formato extraído, estado (inclui `AGUARDANDO_CANAL` e `EXPIRADO`) |
| `Video` | candidato, modo de entrada (auto/sugestão/direto), "como vai ser", títulos, roteiro, fontes das afirmações, similaridades, variação usada, estado, caminho do MP4, id no YouTube |
| `Execucao` | vídeo, etapa, tentativa, chave de idempotência, início, fim, erro |
| `Metrica` | vídeo, momento (48h/7d/28d), CTR, views, duração média, retenção 30 s, inscritos |
| `Publico` | canal, data, idade, gênero, país (a cada 10 vídeos) |
| `Descarte` | vídeo, motivo escrito pelo usuário |

## Estados

Os do [04 §3](04-arquitetura.md#3-estados-de-um-vídeo). Toda transição é gravada; transição inválida é erro. Reprocessar uma etapa invalida as seguintes.

## Regras de roteamento

- O vídeo é escrito e narrado no idioma do outlier e enviado ao canal do mesmo nicho + idioma.
- Sem canal: candidato em `AGUARDANDO_CANAL`, alerta no painel, **nada é produzido nem guardado** além do registro do candidato. Expira em 14 dias.
- A cota de uploads é dividida entre os canais pelo score dos candidatos.

## Regras que bloqueiam um vídeo

- Similaridade do roteiro com a transcrição da fonte ou com vídeo anterior do canal acima do limite configurado.
- Mesma estrutura de abertura em 3 vídeos seguidos.
- Tática proibida (medo, urgência falsa, isca, promessa de resultado).
- Conselho médico, psicológico clínico, financeiro ou jurídico.
- Título ou thumbnail que não correspondem ao conteúdo.
- Asset sem licença registrada.

## Pronto para a Fase 1 quando

`docker compose up` sobe tudo no servidor; o admin entra com Google, dá papel de moderador a outra pessoa e conecta um canal; um tema digitado no painel vira um MP4 em ≤ 30 min, seguindo o norte do canal; o vídeo vai como privado ao YouTube; reiniciar o servidor no meio não perde o estado; os testes passam.
