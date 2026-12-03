# 0022. Vídeos de referência para nicho feito à mão
Status: aceita | Data: 2026-12-02

## Contexto
A ADR 0017 dizia que "um nicho criado à mão não tem outliers e não recebe temas": os vídeos de referência de um nicho vinham só do candidato do Discovery que o criou. O dono criou um nicho à mão para vender um guia e disse que esse nicho também precisa ter vídeos automáticos.

## Opções consideradas
1) Ligar um candidato já existente do Discovery a um nicho existente. 2) Uma busca dirigida: um termo e um idioma digitados na página do nicho, usando a busca do Discovery. 3) Uma tabela própria de termos por nicho, reabastecida toda semana. 4) Colar endereços de vídeos do YouTube.

## Decisão
Opção 2.
- **Na página do nicho**, o cartão **Reference videos** mostra quantos vídeos de referência o nicho tem e de quais buscas vieram, e deixa um admin buscar mais: **Search term**, **Language** e **Find reference videos**. Cada busca anterior tem um **Search again**.
- **`POST /api/niches/:id/reference-search`** (admin) com `{ seed, language }` inicia uma execução do Discovery só para esse par. O candidato encontrado já é salvo ligado ao nicho (`status: CREATED`, `createdNicheId`), sem rascunho pela IA. Nada do que o admin digitou vai para um prompt.
- **A automação não mudou:** ela continua lendo os vídeos pelo vínculo `createdNicheId` e pelas buscas de mesmo termo e idioma. Sem migração.
- **Mesmo termo, mesma grafia:** sem diferenciar maiúsculas, a busca usa a grafia que o nicho já tem; se não tiver, a de Settings › Discovery ou a de um candidato do mesmo idioma. Assim tudo cai no mesmo conjunto, que a automação compara letra por letra.
- Vale a regra de **uma execução do Discovery por vez** (409 `discovery_running`) e o mesmo orçamento de cota do YouTube: cada busca custa cerca de 100 a 200 unidades.
- `GET /api/niches/:id` passa a devolver `references: { sources: [{ seed, language }], videos }`.

## Consequências (o que fica mais fácil, o que fica mais difícil)
- Um nicho feito à mão gera vídeos automáticos depois de uma busca que encontre vídeos e de ter o conteúdo preenchido (sem conteúdo o canal segue bloqueado, como antes).
- Uma busca que não encontra nenhum vídeo acima da média não guarda nada: a tela diz para tentar um termo mais amplo.
- O termo de um nicho feito à mão **não** entra na busca semanal: quando os vídeos acabarem (até 10 por busca e idioma), é preciso clicar em **Search again**. A opção 3 resolveria isso e ficou para depois.
- Substitui a última frase do item "De onde vêm os outliers" da ADR 0017.
