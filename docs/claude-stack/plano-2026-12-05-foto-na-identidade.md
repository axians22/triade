# Plano · foto no avatar e no banner (05/12/2026)

Pedido do dono: o avatar e o banner da identidade passam a usar uma foto de banco de imagens.

```
Criar identidade ─▶ IA escreve textos, cores e um termo em inglês ─▶ API busca a 1ª foto ─▶ guarda no banco
Trocar foto ─▶ GET photos?query&page ─▶ PUT photo {provider, photoId} ─▶ API relê pelo id e baixa
Painel ─▶ GET photo (bytes) ─▶ data URL dentro do SVG ─▶ PNG
```

- **Fonte:** Pexels se houver chave, senão Pixabay (mesma regra do render). O dono hoje só tem a do Pixabay.
- **Guardar, não apontar:** tabela `channel_photos` (bytes e autor). O Pixabay não permite hotlink permanente.
- **Segurança:** o cliente manda só o id; o endereço vem da resposta do provedor e só é baixado de
  `images.pexels.com` ou `pixabay.com`/`cdn.pixabay.com`, em https, sem redirecionamento, só JPEG/PNG, até 8 MB.
  Rotas de escrita e busca só para admin. A CSP libera as miniaturas desses dois sites.
- **Falhas:** sem chave, sem resultado ou provedor fora do ar: a identidade é criada só com as cores.
- **Listas:** busca paginada no servidor (9 por página, total na resposta).
- **Limite:** o Pixabay entrega até 1280 px de largura; no banner (2560 px) a foto é ampliada. O Pexels não tem
  esse limite.
- **Rollback:** reverter o commit e apagar a tabela `channel_photos`.

## Passos

1. Cliente dos dois bancos de fotos, serviço, rotas e migração; testes de integração com provedores falsos.
2. Identidade criada pela IA já escolhe a foto.
3. Painel: foto no avatar e no banner, escolher, trocar, tirar, crédito; testes.
4. Conferir no navegador com a chave real, `/testar` o fluxo, `/seguranca` nas rotas novas, `/revisar`, `/entregar`.
