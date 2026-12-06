# Segurança · um canal com um texto (05/12/2026)

Escopo: o diff da junção em `channels` ([ADR 0030](adr/0030-um-canal-com-um-texto.md)).

```
navegador ──(Host + Origin)──▶ /api/channels… ──▶ Postgres (tokens cifrados)
Google ──callback (state assinado + cookie)──▶ conta no canal do state
texto do canal / candidato da Descoberta ──(dado escapado)──▶ IA
```

## Achados

Nenhum crítico, alto ou médio.

## Conferido

- Tokens: o canal conectado manteve o id e o AAD (`channel:{id}:…`); o refresh token migrado decifra no container. As
  respostas da API não trazem tokens.
- OAuth: o `state` leva o canal e o hash do cookie do navegador; começar exige `Origin` igual a `PUBLIC_URL`; conta já
  em outro canal é recusada (índice único); conectado, outra conta é recusada.
- SQL: só consultas parametrizadas; nenhum `queryRawUnsafe`. Sem `dangerouslySetInnerHTML`.
- Entrada: corpos estritos, UUID nos parâmetros, `pageSize` até 100, texto até 12.000 caracteres.
- IA: texto, assunto e pedido vão entre tags com `<`, `>` e `&` escapados; a resposta passa por esquema. O risco de o
  texto de um candidato (vindo de títulos de terceiros) influenciar o roteiro continua como antes: o dono revisa o vídeo
  privado antes de publicar.
- Migração em transação; nenhum segredo no diff.

## Não coberto

- Componentes vulneráveis (nenhuma dependência mudou; `npm audit` consulta a internet e não foi rodado).
- O risco do túnel sem login já aceito pelo dono ([ADR 0029](adr/0029-sem-login.md)).
