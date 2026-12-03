# Auditoria de segurança · 2026-12-02

Escopo: só o que entrou hoje (plano `plano-2026-12-02-fluxo-do-painel.md`). Quatro rotas novas na API e as telas novas do painel. Auditoria estática local, mais chamadas à aplicação em 127.0.0.1. O achado A1 de `seguranca-2026-12-01.md` (modo local expõe o painel) continua aberto e não muda.

## Modelo

```
 staff (admin, moderador) ──► web ──/api──► API NestJS ──► Postgres
      navegador                              │
      sessionStorage: só a marca             ├─ GET  /overview                       staff   leitura
      "passo a passo ligado"                 ├─ GET  /videos?channelId=              staff   leitura
                                             ├─ DELETE /videos/:id                   admin   apaga linha e jobs
                                             └─ POST /automation/channels/:id/make   admin   chama a IA e enfileira um vídeo
```

Nenhuma rota nova é pública. Nenhuma fronteira nova: as mesmas de ontem.

## Achados

### Baixo

**B1. Id vindo do endereço entrava sem escape no caminho da chamada à API.**
Evidência: `web/src/pages/channels/ChannelPage.tsx` (`/automation/channels/${id}/make`) e `web/src/pages/videos/VideoDetailPage.tsx` (`DELETE /videos/${id}`), com `id` lido de `useParams`.
Cenário: um link `/channels/..%2F..%2F<outra rota>` faria o `fetch` normalizar o caminho para outra rota da API. Na prática o botão só aparece depois que o canal (ou o vídeo) é encontrado pelo id exato, então não há como chegar ao clique; é defesa em profundidade.
Correção aplicada: `encodeURIComponent` nas três chamadas novas.

**B2. "Generate new video" em dois cliques simultâneos gasta duas chamadas de IA.**
Evidência: `api/src/automation/ideas.service.ts` `makeNow()` não usa a trava `running` do agendador.
Cenário: dois admins clicam ao mesmo tempo; os dois pedidos escrevem um tema para o mesmo outlier. A restrição única `(channel_id, source_video_id)` desfaz a segunda transação inteira, então só um vídeo nasce; o custo é uma chamada de IA gratuita a mais. Depois disso o canal fica `busy` até o vídeo terminar, o que limita o ritmo.
Sem correção: só admin chega à rota e o efeito é uma chamada perdida.

## Verificado e sem achado

- Controle de acesso: `GET /overview` e `GET /videos` só staff (403 para usuário comum, 401 sem sessão); `DELETE /videos/:id` e `make` só admin (403 para moderador). Coberto por testes de integração.
- CSRF: `DELETE` e `POST` passam pela checagem de `Origin` do guard global (conferido na aplicação rodando: 403 `origin_not_allowed`).
- Entrada: ids validados como UUID (`z.uuid()`), consulta com `z.strictObject`; `channelId=x` responde 400.
- Vazamento: `/overview` devolve `VideoView`, que não tem caminho de arquivo, sessão de upload nem token (teste confere a ausência de `videoPath`).
- Apagar vídeo: trava as linhas de job antes, recusa vídeo em andamento (409), e a ideia de origem fica, então o outlier não volta para a fila. O vídeo no YouTube não é tocado.
- Injeção: sem SQL montado por texto (só `$queryRaw` com template), sem `dangerouslySetInnerHTML`, `innerHTML` ou `eval` nas telas novas; migalhas e títulos passam pelo escape do React.
- Navegador: o `sessionStorage` guarda só `triade:walkthrough=1`.
- Segredos: nenhum padrão de chave no diff.

## Não coberto

- Dependências (`npm audit` consulta a internet; não rodei). Nenhum pacote foi adicionado hoje.
- A fábrica, a infraestrutura e o que já tinha sido auditado antes.
- Injeção de prompt por título de outlier (B4 de ontem): "Generate new video" usa o mesmo caminho, com as mesmas atenuantes.

---

# Segurança · página de venda do canal · 2026-12-02 (tarde)

Escopo: só o que mudou ([ADR 0021](adr/0021-pagina-de-venda-do-canal.md)): `PUT`/`DELETE /api/channels/:id/product`, o campo `product` em `GET /api/public/blog/:slug`, `SalesPage.tsx` e `ChannelProduct.tsx`.

## Modelo

```
 admin (painel) ──PUT product──► API ──► youtube_channels.product (JSON)
                                  │
 visitante (sem login) ──GET /public/blog/:slug──► publicProduct(row) ──► SalesPage
                                                   └ link de pagamento ──► site de terceiros (outra aba)
```

Fronteira nova: texto digitado por um admin passa a ser mostrado a qualquer visitante, e um link digitado por um admin vira um link clicável numa página pública.

## Achados

| # | Gravidade | Achado | Situação |
|---|---|---|---|
| P1 | Média | Canal desconectado continuava vendendo: a página pública servia o produto, e o painel não mostrava mais a seção para removê-lo | Corrigido: canal inativo responde `product: null`; teste de integração |
| P2 | Baixa | `https:pay.example.com` (sem `//`) passava na validação e, num link, vira um caminho da própria página | Corrigido na API e na tela: exige `https://` literal; testes |
| P3 | Baixa | Vendedor "identificado" com um caractere em cada campo | Corrigido: tamanhos mínimos e CPF/CNPJ por contagem de dígitos (sem conferir dígito verificador) |
| P4 | Baixa | A resposta pública do canal ficava dois minutos no navegador, então um produto removido seguia aparecendo | Corrigido: `Cache-Control: no-cache` nessa rota |

## Verificado e sem achado

- **XSS:** todo texto do produto é renderizado como texto pelo React; não há `dangerouslySetInnerHTML`. A API recusa `<` e `>` em todos os campos.
- **Link de pagamento:** só `https://` com domínio, sem usuário e senha; conferido de novo na tela; abre com `target="_blank"` e `rel="noopener noreferrer nofollow"`.
- **Autorização:** `PUT` e `DELETE` são só de admin (403 para moderador, 401 sem sessão) e passam pela checagem de `Origin` das rotas que alteram dados.
- **Vazamento:** a resposta pública traz só o produto completo, sem `updatedAt`; produto incompleto, inválido ou de formato antigo vira `null`. Tokens, conteúdo do nicho e dados de vídeo continuam fora.
- **Tamanho:** todos os campos e listas têm limite; a rota pública segue com o limite de pedidos por IP.
- **CSS:** as cores da página são fixas; nenhum valor digitado entra em `style`.

## Não coberto

- **O conteúdo do que o admin escreve.** A API não impede uma promessa de ganho ou um dado falso de vendedor; isso é responsabilidade de quem publica.
- **O site de pagamento de terceiros** para onde o botão leva.
- **Modo local pelo túnel (achado A1, ainda aberto):** enquanto `LOCAL_MODE=true`, quem tem o endereço do túnel é admin e pode gravar um produto.
- `npm audit` não foi rodado (consulta a internet).

---

# Segurança · vídeos de referência e e-book · 2026-12-02 (noite)

Escopo: [ADR 0022](adr/0022-videos-de-referencia-para-nicho-feito-a-mao.md) e [ADR 0023](adr/0023-ebook-escrito-pela-ia.md).

## Achados

| # | Gravidade | Achado | Situação |
|---|---|---|---|
| E1 | Alta | Pedir um livro novo enquanto o mesmo era escrito iniciava um segundo escritor | Corrigido: recusado (409); falha só marca a própria execução |
| E2 | Média | Apagar um livro não aprovado colocava na página o produto que esperava leitura | Corrigido: o link de pagamento sai do produto; aviso na confirmação |
| E3 | Baixa | A aprovação não dizia qual livro foi lido | Corrigido: leva o `startedAt`; 409 se mudou |
| E4 | Baixa | Quebrar uma palavra enorme custava tempo cúbico e travava a API | Corrigido: uma passada |

## Verificado
- Rotas novas: escrita e download só de admin; leitura de estado de staff; nenhuma rota pública para os arquivos; nome do arquivo derivado do título, `no-store` e `nosniff`.
- O manuscrito nunca sai em JSON, nem no painel nem na página pública.
- Texto do admin vai à IA como dado escapado; a busca de referência não usa IA e cobra cota antes de cada chamada.
- `<` e `>` são retirados do que a IA devolve.

## Não coberto
- A veracidade do que a IA escreve (houve um erro de conta); depende da leitura do dono.
- Modo local pelo túnel (A1, aberto): quem tem o endereço é admin e pode gerar, baixar e aprovar e-books e gastar cota.
- `npm audit` (consulta a internet).

---

# Segurança · auditoria pelo `/seguranca` dos commits `f3b8220` e `ad2962b`

## Modelo

```
 visitante (sem login) ─► /blog/:slug ─► product (só completo e com e-book aprovado ou sem e-book)
 staff ─► GET /channels, GET /channels/:id/ebook (estado, sem manuscrito)
 admin ─► product, e-book (escrever, aprovar, apagar, baixar), busca de referência
                │                     │                        │
                ▼                     ▼                        ▼
            Postgres          IA gratuita (externa)      YouTube Data API (cota)
 [fronteira em modo local: o túnel público entra como admin]
```

## Achados

| # | Gravidade | Achado | Evidência e cenário | Situação |
|---|---|---|---|---|
| A1 | **Alta** (já aberto desde 01/12; consequência nova) | Em modo local, o túnel público dá poder de admin a qualquer pessoa com o endereço | `docker-compose.override.yaml` liga `LOCAL_MODE` e põe o túnel em `APP_ORIGINS`. Agora um estranho pode **trocar o link de pagamento da página de venda** (o comprador paga a ele), aprovar um e-book não lido, baixar o arquivo que se vende e gastar as cotas de IA e YouTube | **Risco aceito pelo dono em 02/12/2026**: o túnel e o modo local continuam ligados. Vale rever antes de cadastrar um link de pagamento real |
| E5 | Baixa | Aprovar e apagar um e-book não registravam quem fez | `ebook.service.ts`: só início e retomada iam para o log | Corrigido |
| E6 | Baixa | Um erro inesperado durante a escrita punha a mensagem inteira no log, que pode citar o texto do livro | `ebook.service.ts`, `run().catch` | Corrigido: só o nome do erro |

## Verificado e sem achado
- Rotas novas com `@AdminOnly`/`@StaffOnly` sob o `AuthGuard` global; métodos que alteram dados exigem `Origin` permitido (`auth.guard.ts`).
- Nenhum `dangerouslySetInnerHTML`, `eval`, SQL cru, processo externo ou leitura e escrita de arquivo no código novo.
- Nenhuma dependência nova.
- Histórico inteiro sem os padrões de chave procurados (Groq, Google, GitHub, AWS, chave privada); só `.env.example` é versionado.
- PDF: textos entram como hexadecimal, cores são fixas e o nome do arquivo é derivado do título.

## Não coberto
`npm audit` (consulta a internet); o conteúdo escrito pela IA; o serviço de pagamento de terceiros.

