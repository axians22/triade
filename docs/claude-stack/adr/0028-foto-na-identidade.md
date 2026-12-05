# ADR 0028 · Foto de banco de imagens no avatar e no banner

**Data:** 05/12/2026 · **Situação:** aceito · complementa o [ADR 0018](0018-identidade-do-canal.md)

## Contexto

O avatar e o banner eram desenhados só com o nome e as cores. O dono pediu foto de banco de imagens.

## Decisão

- Pexels quando há chave, senão Pixabay: a mesma regra do render. Nenhuma IA gera imagem.
- A IA de texto devolve um termo em inglês; a identidade nova fica com a primeira foto dele. O admin troca ou tira.
  Sem chave ou sem resposta, a identidade fica só com as cores.
- Os bytes são guardados em `channel_photos`: o Pixabay não permite hotlink permanente, e o desenho em SVG só
  aceita a foto embutida.
- O navegador manda só o id; a API relê a foto no provedor e baixa apenas dos domínios dele.
- Com foto, avatar e banner saem em JPEG (o PNG pode passar do limite de banner do YouTube).

## Consequências

- Trocar o idioma do canal apaga a identidade e a foto.
- O Pixabay entrega até 1280 px de largura: no banner de 2560 px a foto é ampliada.
- O blog público continua sem a foto.
- A documentação da API do Pixabay pede cache de 24 h das buscas; a Tríade não faz esse cache (buscas só manuais ou
  na criação da identidade).
