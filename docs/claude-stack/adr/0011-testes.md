# 0011. Estratégia de testes
Status: aceita | Data: 2026-11-29

## Contexto
Os riscos da Fase 1 estão em banco, fila, estados e integrações.

## Opções consideradas
1) Igual ao scalex. 2) Só unidade. 3) Igual ao scalex + Playwright.

## Decisão
**Vitest** 5. Unidade: regras puras (estados, roteamento, Settings, cifra, código de instalação). Integração: API real (supertest) contra Postgres de teste (banco `*_test`, limpo a cada teste), com Google, YouTube, IA e MoneyPrinterTurbo trocados por dublês. Painel: Vitest + Testing Library. Ponta a ponta com serviços reais só no QA, quando houver as chaves.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: copiar helpers de teste do scalex. Fica mais difícil: integração precisa de um Postgres rodando.

## Fontes (URL e data de acesso, se houve pesquisa)
scalex/backend/test; escolha do usuário em 29/11/2026.
