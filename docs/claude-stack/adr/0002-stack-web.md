# 0002. Stack da aplicação web
Status: aceita | Data: 2026-11-29

## Contexto
D6: usar a stack do scalex para copiar login, papéis, Settings e provedores de IA.

## Opções consideradas
1) A stack do scalex. 2) Outra stack TypeScript (Fastify, Next.js).

## Decisão
Node 24, TypeScript, **NestJS 12** (estável atual 12.6.3), **React 19.3** + **Vite 8.4**, **zod 4.6**, `google-auth-library` 11.3 e `googleapis` 190 para o YouTube. Versões exatas fixadas no `package.json`, como no scalex.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: copiar módulos do scalex quase sem mudança. Fica mais difícil: NestJS tem mais cerimônia que um framework mínimo.

## Fontes (URL e data de acesso, se houve pesquisa)
npm registry (`npm view`), acessado em 29/11/2026; scalex/backend/package.json.
