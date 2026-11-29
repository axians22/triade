# 0012. Execução local e empacotamento
Status: aceita | Data: 2026-11-29

## Contexto
D8/D9: tudo em Docker, local primeiro, depois Coolify.

## Opções consideradas
1) Docker Compose local + compose do Coolify. 2) Rodar sem Docker.

## Decisão
`docker-compose.yaml` (dev: Postgres, api, web, factory, portas só em 127.0.0.1) e `docker-compose.prod.yaml` (Coolify: domínio só no web/api, Postgres e factory sem porta pública, segredos só em runtime). `GET /api/health` com o estado do banco e da fábrica. Logs do Nest em JSON, sem dados sensíveis.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: o mesmo compose roda local e no Coolify. Fica mais difícil: o MoneyPrinterTurbo pesa (GB de imagem); a primeira subida é lenta.

## Fontes (URL e data de acesso, se houve pesquisa)
Decisões D8 e D9; scalex/docker-compose.prod.yaml.
