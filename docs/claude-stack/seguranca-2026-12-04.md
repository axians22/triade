# Auditoria de segurança · 04/12 · Tema › Canal › Página

Escopo: diff desde `aa4ecf1` (API de temas, painel novo, cartões na página pública, cadastro em etapas). Estática, local, mais três requisições ao ambiente local.

```
visitante ──▶ /api/public/blog* (sem login) ──▶ nome da página, identidade, vídeos públicos, produto, cartões, vendedor
staff     ──▶ GET /api/themes, /api/themes/tree
admin     ──▶ POST/PATCH/DELETE /api/themes, POST /themes/:id/channel-names, POST /niches/:id/content-draft,
              PUT /channels/:id/offers           (sessão + Origin permitido) ──▶ Postgres, IA gratuita
Google    ──▶ /api/channels/oauth/callback (state assinado) ──▶ redireciona só para PUBLIC_URL
```

## Verificado
| Risco | Resultado |
|---|---|
| Acesso por papel | Temas: leitura só staff; escrita, nomes pela IA, rascunho e cartões só admin |
| CSRF | `POST /api/themes` sem `Origin` ou com origem de fora: 403 |
| Paginação | `pageSize=1000` na árvore: 400 (máximo 100) |
| XSS e links | Nenhum `dangerouslySetInnerHTML`; link de cartão aceito só como https na API e conferido de novo na página |
| Injeção | SQL cru só com parâmetros (`$queryRaw` e `$executeRaw` com template) |
| Redirecionamento aberto | O retorno do Google monta o endereço com `PUBLIC_URL` e o id do `state` assinado |
| Dados pessoais | O vendedor só sai na API pública quando há cartão pago ou produto à venda |
| Segredos | Nenhum padrão de chave no diff nem nos arquivos novos |

## Achados (da revisão independente), corrigidos
- **Alto:** reconectar o canal em outro idioma deixava a conexão antiga órfã, com a página pública no ar e sem botão para tirá-la. Agora a nova conexão reaproveita a linha; contas que sobraram de antes aparecem em Settings para desconectar.
- **Médio:** o botão Reconnect de uma conexão antiga podia deixar duas contas ativas no mesmo canal.
- **Baixo:** caractere NUL num cartão viraria erro 500; o limite de 100 temas podia ser passado por criações simultâneas.

## Não coberto
- `npm audit` (consulta a internet; não foi pedido).
- O túnel com modo local segue aberto sem login, risco aceito pelo dono em 02/12.
