# 0016. Ideias de nome de canal no nicho
Status: aceita | Data: 2026-12-01

## Contexto
Depois de escolher o nicho, o dono precisa criar o canal no YouTube e não tem um nome. Ele pediu que o nicho traga alguns nomes de canal. O painel só conecta canais que já existem, então o nome é escolhido antes, fora dele.

## Opções consideradas
1) Botão na página do nicho que pede nomes à IA gratuita, por idioma, e guarda a lista no nicho. 2) Pedir os nomes dentro do rascunho da Descoberta. 3) Verificar se o nome está livre com `search.list` do YouTube.

## Decisão
Opção 1.
- **Onde:** cartão **Channel name ideas** na página do nicho. O admin informa o idioma do canal (a mesma tag BCP-47 dos canais, como `pt-BR`) e aperta **Suggest names**; staff só lê.
- **Rota:** `POST /api/niches/:id/channel-names` (admin, corpo `{ language }`), devolve o nicho. Erros da IA seguem os códigos de sempre (`ai_key_missing` 503, `ai_bad_output` 502…) e não mexem no que estava guardado.
- **Pedido à IA:** `AiService.generateJson` com a ordem de provedores do Settings. Instruções fixas; o nome do nicho, o idioma, os títulos dos canais já conectados ao nicho e o norte atual vão **como dados entre tags, escapados**. Sem norte, a IA usa só o nome do nicho.
- **Regras dos nomes:** 8 nomes no idioma pedido, de 1 a 4 palavras e até 40 caracteres, originais; nada de nome de canal, pessoa, marca, religião ou instituição real; nada de "official", "doctor", "cure", "news"; sem emoji, hashtag ou "@". Cada nome vem com um motivo curto em inglês.
- **Do nosso lado:** nomes que só diferem em maiúsculas, acentos ou espaços contam como um; ficam no máximo 12 e no mínimo 3 (menos que isso é `ai_bad_output`). O handle mostrado (`@…`, só letras ASCII e dígitos, até 30) é calculado do nome, não vem da IA.
- **Guarda:** coluna `niches.channel_name_ideas` (JSONB, `[]` por padrão): uma entrada por idioma `{ language, names: [{ name, why }], createdAt }`, a mais nova primeiro, até 10 idiomas. Pedir de novo para um idioma troca a lista dele. A gravação trava a linha do nicho para dois pedidos simultâneos não se apagarem.
- **Sem verificação no YouTube:** a opção 3 custaria 100 unidades de cota por nome e não garante que o handle esteja livre. O cartão avisa para conferir no YouTube antes de usar.

## Adendo (04/12/2026): escolha do nome
O dono pediu que o nome do canal seja um select. O admin escolhe uma das ideias de cada idioma num select; a escolha fica na própria entrada do JSON (`chosen`, nome da lista ou `null`, sem migração) e é gravada por `PUT /api/niches/:id/channel-names/choice` com `{ language, name }` (admin; 404 sem lista do idioma, 400 para nome fora da lista; mesma trava da sugestão). O nome escolhido, com o handle, aparece em **Connect a channel** enquanto o idioma não tem canal ativo. Pedir nomes de novo limpa a escolha. Staff continua vendo a lista, com o escolhido marcado. A escolha não cria nem renomeia canal: o título continua vindo do YouTube.

## Consequências (o que fica mais fácil, o que fica mais difícil)
Fica mais fácil: sair do nicho com opções de nome coerentes com o norte, em cada idioma. Fica mais difícil: nada garante que o nome esteja livre nem que não lembre uma marca; a checagem continua manual. As listas antigas não têm histórico: pedir de novo apaga a anterior daquele idioma.

## Fontes (URL e data de acesso, se houve pesquisa)
Pedido do dono em 01/12/2026; ADRs 0004, 0010 e 0015.
