# 0007. Canais do YouTube: OAuth e tokens
Status: aceita | Data: 2026-11-29

## Contexto
A Tríade precisa enviar vídeos e ler dados de canais conectados pelo admin (D7).

## Opções consideradas
1) OAuth com escopos mínimos e tokens cifrados no banco. 2) Chave de API só leitura (não envia vídeo).

## Decisão
OAuth 2.0 do Google com `state` assinado e escopos `youtube.upload` e `youtube.readonly` (Analytics fica para a Fase 3). Tokens cifrados com AES-GCM (`aes-gcm.ts` do socialgate), chave em `TOKEN_ENCRYPTION_KEY`. Cada canal guarda nicho, idioma (único por nicho + idioma), estado do token (connected, expiring, expired, error) e `expiresAt`; o painel avisa 2 dias antes dos 7 dias do modo Teste. Upload sempre `privacyStatus: private`.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: copiar o fluxo de contas do socialgate. Fica mais difícil: reconectar toda semana até o app ser verificado.

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/socialgate/src/accounts; documentação do Google OAuth sobre tokens em modo Teste (D7).
