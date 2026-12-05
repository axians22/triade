# Plano: conteúdo do canal por prompt

## Pedido
Um texto livre na etapa **Content** (cadastro e Settings › Edit content). A IA preenche **todos** os campos atuais a partir dele. O dono confirmou: "como se tivesse todos os campos atuais".

## Desenho
```
prompt + idioma ──► POST /niches/:id/content-draft ──► IA gratuita ──► todos os campos (nada gravado)
                                                                         │ o admin revisa (campos recolhidos)
                        PUT /niches/:id/north (campos + prompt) ◄────────┘  nova versão
```
- Coluna `niche_norths.prompt` (texto, padrão vazio). Versões antigas ficam sem prompt.
- Roteiro, ideias, identidade e e-book continuam lendo os campos; o prompt não vai para eles.
- Duração: vale a do prompt; sem ela, a dos Settings. Chamada final e variações que a IA não mandar ficam vazias.
- O prompt entra no pedido como dado delimitado e escapado; as regras fixas (nada de persona real, promessa de saúde ou dinheiro, manipulação) continuam valendo.
- Até 4.000 caracteres; fora do limite de 10.000 dos campos.
- Gerar substitui todos os campos (a tela avisa). Falha da IA não apaga nada.
- Listas novas: nenhuma. Rollback: a coluna pode ficar.

## Passos e testes
1. API: migração, `northSchema.prompt`, rascunho completo. Unidade (conversão do rascunho, escape) e integração (prompt obrigatório, gravado na versão).
2. Painel: prompt + **Generate content**, campos recolhidos, prompt na visão e no histórico. Testes do cadastro e do canal.
3. README, ADR 0026, QA local, revisão e commit local.
