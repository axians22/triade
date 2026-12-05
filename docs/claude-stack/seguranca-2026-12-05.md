# Segurança · foto na identidade do canal (05/12/2026)

Auditoria estática, só do diff desta entrega.

```
navegador (admin) ─▶ API ─▶ api.pexels.com | pixabay.com/api   (busca, leitura por id)
                      └──▶ images.pexels.com | pixabay.com     (arquivo) ─▶ Postgres ─▶ navegador (staff)
navegador ─▶ miniaturas direto dos domínios do provedor (CSP img-src, sem referrer)
```

## Achados

| Gravidade | Achado | Situação |
|---|---|---|
| Baixa | O endereço da página da foto, vindo do provedor, ia para um link do painel sem conferir o esquema (`stock-photos.ts`). Exigiria o provedor responder algo como `javascript:`. | Corrigido: só `https`, com teste |
| Baixa | A busca é um GET: no modo local, uma página de terceiros aberta no mesmo navegador poderia disparar buscas e gastar cota do provedor. Não lê a resposta nem altera dados. | Aberto |

Nenhum crítico, alto ou médio.

## Conferido

- **Acesso:** buscar, escolher e tirar só para admin; ver a foto só para staff; testes de 401 e 403. Escritas passam
  pela checagem de Origin.
- **SSRF:** o navegador manda só um id numérico; o arquivo é baixado apenas em `https` dos domínios do provedor, sem
  porta, usuário ou redirecionamento; teste com endereço externo.
- **Arquivo:** limite de 8 MB lido em partes, tempo máximo de 15 s, JPEG ou PNG pelos primeiros bytes; servido com o
  tipo conferido e `nosniff`.
- **SVG:** só entra data URL JPEG ou PNG em base64.
- **Chaves:** a URL do Pixabay leva a chave e não aparece em erro nem em log.
- **Histórico e diff:** nenhum segredo novo.

## Não coberto

Dependências (sem `npm audit`), os termos de uso dos provedores e o restante da aplicação, incluindo o risco já
aceito do modo local com túnel.
