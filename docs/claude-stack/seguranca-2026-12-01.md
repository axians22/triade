# Auditoria de segurança · 2026-12-01

Escopo: o que entrou nesta data e ainda não tinha sido auditado. Páginas públicas dos canais (ADR 0019), identidade do canal (ADR 0018), temas automáticos (ADR 0017) e nomes de canal (ADR 0016). Auditoria estática local, mais consultas à aplicação rodando em 127.0.0.1.

**Correções (aprovadas pelo dono no mesmo dia):** M1, M2, B1, B2 e B3 corrigidos, com teste. A1 segue aberto (depende de domínio e login Google); B4 e B5 ficam registrados.

- M1: cada IP tem 120 requisições por minuto nas rotas públicas (`PublicRateLimit`, resposta 429) e as listas de vídeos são reaproveitadas por 60 s (`TtlCache`); o canal é conferido a cada pedido, então tirar a página do ar vale na hora.
- M2: com `PUBLIC_URL` definido (produção), o servidor web usa esse endereço e ignora o cabeçalho `Host`.
- B1: o endereço `sitemap` é recusado. B2: o link do outlier é montado pelo id do vídeo. B3: só `#rrggbb` entra no SVG.

## Modelo

```
 visitante / buscador ──────────────┐
                                    ▼
 staff (admin, moderador) ──► web (server.mjs) ──/api──► API NestJS ──► Postgres
        navegador                 │  /blog: lê /api/public/blog          │
                                  │  e monta <head>, sitemap, robots     ├──► IA gratuita (Groq…)   título de outlier, norte
                                  ▼                                      ├──► YouTube Data API      token do canal (leitura, upload)
                             SPA (React)                                 └──► fábrica (MoneyPrinterTurbo)
```

Fronteiras: (1) internet → web, agora com rotas sem login; (2) web → API, pela rede interna; (3) API → IA, com texto vindo do YouTube; (4) API → YouTube, com o token do canal.

Dados sensíveis: tokens OAuth dos canais (cifrados), chaves de API, norte do nicho, briefing dos temas, outliers de origem.

## Achados

### Alto

**A1. Em modo local, publicar o blog expõe o painel inteiro.**
Evidência: `api/src/auth/auth.guard.ts:44` trata toda requisição como o admin local quando `LOCAL_MODE=true`; `docker-compose.override.yaml` aponta `APP_ORIGINS` para o túnel Cloudflare.
Cenário: quem recebe o link `/blog/<canal>` troca o caminho por `/settings` ou `/channels` e vira admin: lê e troca chaves, desconecta o canal, cria vídeos.
Não é falso positivo: o `robots.txt` só pede a buscadores que não indexem; não bloqueia ninguém.
Correção: antes de divulgar qualquer endereço do blog, `LOCAL_MODE=false` com login Google, em domínio próprio. Já existia; o blog torna o risco concreto porque agora há um endereço feito para ser divulgado.

### Médio

**M1. Rotas públicas sem limite de requisições nem cache.**
Evidência: não há throttler na API; `api/src/blog/blog.controller.ts` (`@Public()`) consulta o banco a cada chamada; `BlogService.paths()` lê até 1.000 vídeos por canal; `web/server/server.mjs` faz uma chamada à API a cada `/blog/*` e `/sitemap.xml`.
Cenário: um script pedindo `/sitemap.xml` ou `/blog/<canal>` em laço ocupa o Postgres e a API, que é o mesmo processo do worker de vídeos e do agendador.
Correção: cache em memória de 60 s por endereço no `BlogService` (com teto de entradas) e limite por IP nas rotas públicas.

**M2. Endereço do site tirado do cabeçalho `Host` em respostas com cache público.**
Evidência: `web/server/server.mjs` `originOf()` usa `X-Forwarded-Host`/`Host` para o `canonical`, o `og:url`, o `sitemap.xml` e o `robots.txt`; os dois últimos saem com `Cache-Control: public, max-age=300`.
Cenário: atrás de um proxy ou CDN que guarde a resposta sem considerar o host, um pedido com `Host` forjado deixa em cache um sitemap apontando para o domínio do atacante.
Atenuante: o host é validado por expressão regular (sem HTML nem caminho), então não há XSS; é envenenamento de cache e de SEO.
Correção: o servidor web usar um `PUBLIC_URL` fixo de ambiente quando existir, e só cair no cabeçalho em desenvolvimento.

### Baixo

**B1. Endereço reservado.** `publicSlugSchema` (`api/src/blog/blog.domain.ts`) aceita `sitemap`, que colide com `GET /api/public/blog/sitemap`: a página desse canal nunca abriria. Correção: recusar `sitemap`.

**B2. Link do outlier vem do JSON guardado.** `web/src/pages/videos/AutomationCard.tsx:32` usa `source.url` como `href`; `parseSource` aceita qualquer texto. Hoje o valor é sempre montado por nós (`discovery.service.ts:284`) e o React 19 bloqueia `javascript:`, então exige adulteração do banco. Correção: montar o link a partir do `videoId` na API.

**B3. Cores entram no SVG sem escape no navegador.** `web/src/pages/channels/identity-art.ts` interpola `colors.*` em atributos. A API valida `#rrggbb` na gravação e na leitura, e o SVG é mostrado em `<img>`, que não executa script. Correção de defesa em profundidade: validar o hex também ali.

**B4. Injeção de prompt por título de outlier.** No modo `auto`, um título do YouTube chega à IA e o tema vira vídeo sem revisão. Atenuantes já presentes: o título vai escapado entre tags, as instruções mandam tratar como dado, a saída é limitada por esquema (200 e 1.000 caracteres), o roteiro passa por outra chamada com as regras do norte e o vídeo sobe privado. Risco residual: um vídeo privado com conteúdo fora do norte, que o dono vê antes de publicar. Sem correção proposta; recomendação: usar `suggest` em nichos sensíveis.

**B5. O que o índice público revela.** `/blog` mostra o nome interno do nicho (em inglês) de cada canal público, e um canal desconectado continua com a página no ar. Decisão de produto, não falha; registrar.

## Verificado e sem achado

- Controle de acesso: identidade (`POST`/`PUT /channels/:id/identity`), `PATCH /channels/:id`, `POST /automation/run` e `POST /blog/sync` são só de admin; aceitar e dispensar ideia, só de staff; coberto por testes de integração com moderador e usuário comum.
- CSRF: os métodos que alteram estado passam pela checagem de `Origin` do guard global, inclusive nas rotas novas.
- Vazamento nas rotas públicas: teste de integração confere que não saem token, norte, briefing, tema interno, outlier nem ids internos; vídeo `unlisted`, `private` ou removido não aparece.
- Injeção: sem SQL montado por texto (`$queryRaw` só com template parametrizado), sem `dangerouslySetInnerHTML`, `innerHTML` ou `eval`; `<head>` do blog escapado e o bloco JSON-LD com `<` escapado; o caminho `/blog/...` é validado por expressão regular antes de virar chamada à API (sem SSRF nem travessia).
- Corpos validados com `z.strictObject` (sem atribuição em massa).
- Segredos: nenhum padrão de chave nos 6 últimos commits; `.env` e `docker-compose.override.yaml` fora do git; a chave Pixabay colada no chat não está em arquivo do repositório.
- CSP: só foi acrescentado `frame-src https://www.youtube-nocookie.com`.

## Não coberto

- Dependências (`npm audit` consulta a internet; não rodei).
- A fábrica (MoneyPrinterTurbo) e a infraestrutura de deploy.
- Teste dinâmico com carga ou ferramentas de ataque.
- O histórico git anterior aos 6 últimos commits.
- Código já auditado antes desta data.
