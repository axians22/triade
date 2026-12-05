# Auditoria de segurança · remoção do login (05/12/2026)

Escopo: o diff que tira usuários, sessões, papéis e a instalação (ADR 0029), o `OriginGuard`, o OAuth do YouTube preso
a um cookie e a configuração só local. Análise estática local, mais um teste do app rodando em 127.0.0.1.

## Modelo

```
outro site no mesmo navegador ──┐
                                ▼
navegador do dono ──▶ web 127.0.0.1:8180 ──▶ api (OriginGuard) ──▶ Postgres / factory (loopback ou rede interna)
quem tem o link do túnel ──▶ trycloudflare ──┘
Google ──▶ GET /api/channels/oauth/callback (state assinado + cookie do navegador)
```

Sem login, a fronteira é a rede: portas só em loopback, e quem alcança o painel é o dono.

## Achados

| # | Gravidade | Achado | Situação |
|---|---|---|---|
| 1 | Média | Sem conferir o `Host`, um site que apontasse o próprio domínio para 127.0.0.1 (DNS rebinding) leria, pelo navegador do dono, canais, roteiros, vídeos e ajustes (chaves só mascaradas). Escritas já eram barradas pelo `Origin`. O modo local anterior tinha o mesmo. | **Corrigido**: o `OriginGuard` só responde a `Host` de loopback ou de `APP_ORIGINS` / `PUBLIC_URL`; teste unitário e de integração. |
| 2 | Aceito | O link do túnel dá o painel inteiro a quem o tiver. | Risco já aceito pelo dono (02/12). |

## Conferido, sem achado

- **CSRF:** toda escrita exige `Origin` da lista; `null` e ausente são recusados; não há CORS ligado. A única escrita
  por GET é o callback do OAuth, que exige o `state` assinado e o cookie.
- **OAuth:** o `state` (HMAC, 10 minutos) leva só o hash do token; o token fica num cookie HttpOnly, SameSite=Lax,
  Secure quando `PUBLIC_URL` é https, no caminho do callback, apagado na volta. Sem cookie, com o de outro fluxo ou
  com o hash do `state` no lugar do token: recusado, sem chamar o Google.
- **Configuração:** `NODE_ENV=production` e hosts públicos recusados no boot; a imagem sozinha não sobe.
- **Segredos:** respostas continuam só com os 4 últimos caracteres; nada novo em log; nenhum segredo no diff.
- **CSP:** ficou mais restrita (saíram os endereços do login do Google e as fotos de perfil).
- **Banco:** a migração apaga contas, sessões e códigos; backup feito antes, fora do git, com permissão 600.

## Não coberto

- Quem já executa código nesta máquina (alcança o painel e o `.env`).
- Cookie plantado por outro subdomínio de `trycloudflare.com` durante um teste com túnel: não conferido se o domínio
  está na Public Suffix List. Exigiria o link do túnel, que já dá o painel.
- Auditoria de dependências (consulta a internet) e histórico completo do git.
