# 0003. Banco: Postgres + Prisma 7.10.1
Status: aceita | Data: 2026-11-29

## Contexto
Os dados precisam de relações (canais, nichos, vídeos, usuários) e de fila transacional. O scalex usa Postgres + Prisma 7.10.1.

## Opções consideradas
1) Prisma 7.10.1 (estável). 2) Prisma 8 (a tag `latest` hoje é `8.0.0-rc.36`, versão de teste). 3) Outro ORM ou SQL direto.

## Decisão
PostgreSQL 18 + **Prisma 7.10.1** com o adapter `@prisma/adapter-pg`, migrations versionadas (`prisma migrate`). Não usar a 8.0 enquanto for RC.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: copiar o schema e o PrismaService do scalex. Fica mais difícil: subir para o Prisma 8 depois exigirá uma migração de versão.

## Fontes (URL e data de acesso, se houve pesquisa)
npm registry, dist-tags do pacote `prisma`, acessado em 29/11/2026.
