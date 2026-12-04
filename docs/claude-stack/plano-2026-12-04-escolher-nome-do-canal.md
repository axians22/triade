# Plano: escolher o nome do canal num select

Data: 2026-12-04 · Pedido do dono, sobre o cartão **Channel name ideas**: "O nome do canal pode ser um select".

## Interpretação

O Tríade não tem campo de nome de canal: o título vem do YouTube quando a conta é conectada. O select, portanto, serve para **escolher uma das ideias**: a escolha fica salva no nicho, por idioma, e aparece junto de **Connect a channel**, que é onde o dono precisa dela. O select não renomeia canal nenhum.

## Código tocado

```
web  ChannelNames.tsx ── PUT /niches/:id/channel-names/choice ──▶ NichesController
     NicheChannels.tsx ◀── niche.channelNameIdeas[].chosen ───── NichesService (FOR UPDATE)
                                                                 channel-names.ts (JSONB)
```

## Revisão

| Seção | Nota | Observação |
|---|---|---|
| Arquitetura | 9 | A escolha é um campo a mais na entrada do idioma, no JSON que já existe |
| Estados | 9 | sem escolha → escolhido → outro / nenhum; pedir nomes de novo no idioma limpa a escolha |
| Bordas | 9 | idioma sem lista (404); nome fora da lista, por exemplo lista trocada em outra aba (400); dois pedidos ao mesmo tempo (trava a linha, como na sugestão); falha ao salvar mantém o valor anterior |
| Listas | 10 | limitadas por construção: até 12 nomes e 10 idiomas |
| Segurança | 9 | só admin; o nome aceito é um dos guardados, nunca texto livre; corpo estrito |
| Migração | 10 | sem migração: `chosen` é opcional no JSON, entradas antigas leem como `null` |

## Passos

1. **API.** `chosen: string | null` em `ChannelNameIdeas`; função pura `withChosenName`; `PUT /api/niches/:id/channel-names/choice` com `{ language, name | null }`, devolve o nicho.
   - Testes: unidade (`withChosenName`, leitura de entrada antiga, `chosen` que não está na lista vira `null`); integração (403, 400, 404, salva, limpa, sugestão nova limpa).
2. **Painel, cartão de ideias.** Admin vê um select por idioma; abaixo, `@handle` e o motivo do escolhido. Moderador continua vendo a lista, com o escolhido marcado.
3. **Painel, Connect a channel.** Para cada idioma com nome escolhido e sem canal ativo: nome e `@handle`.
   - Testes: escolher chama o PUT, mostra handle e aparece no cartão Channels; moderador não tem select.
4. **Docs.** ADR 0016 (adendo), texto do guia, progresso.

## Pronto quando

Suítes, lint e typecheck passam; no painel local, escolher um nome persiste depois de recarregar.

## Rollback

Reverter o commit. O campo `chosen` que sobrar no JSON é ignorado pela leitura antiga.
