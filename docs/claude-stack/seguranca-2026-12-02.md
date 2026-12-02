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
