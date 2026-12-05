# Tríade

Tríade is a faceless-video factory for YouTube that runs entirely on one server at zero cost. Phase 1 (this code)
turns a topic typed by a moderator, or taken from a reference video, into a finished MP4 and uploads it to a connected YouTube channel as **private**:

1. **Script:** a free AI provider writes the title, description, script and stock-footage search terms, following
   the **north** of the channel's niche (narrator, theme, promise, structure, tone, audience, forbidden topics).
2. **Render:** [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo) v1.3.11 builds the video
   (stock footage from Pexels, voice, subtitles, music).
3. **Upload:** the video goes to YouTube as private, for a person to review and publish.

The product documentation (vision, viability, pipeline, plan) is in Portuguese under [`docs/`](docs/), starting
with [docs/00-visao-geral.md](docs/00-visao-geral.md) and [docs/08-aplicacao.md](docs/08-aplicacao.md).

## Architecture

```
browser ──▶ web (SPA + /api proxy) ──▶ api (NestJS + in-process worker) ──▶ Postgres 18
                                            │                └──▶ factory (MoneyPrinterTurbo, internal only)
                                            └──▶ Google Sign-In, YouTube Data API, free AI providers
```

| Folder | What it is |
|---|---|
| `api/` | NestJS 12 API under `/api`: Google sign-in and sessions, roles, settings, encrypted API keys, themes, channels (`niche` in the code) and their versioned content, their YouTube connections (OAuth), videos and the Postgres job queue (SCRIPT → RENDER → UPLOAD). Prisma 7. |
| `web/` | React 19 + Vite + React Router + Tailwind 4 panel, in English. `web/server/server.mjs` serves the build and proxies `/api` in the container. |
| `factory/` | The MoneyPrinterTurbo image (tag `v1.3.11`, commit checked at build time), API only, non-root. |
| `docker/` | Postgres init script (creates the `triade_test` database). |
| `docs/claude-stack/` | Engineering docs in Portuguese: [architecture](docs/claude-stack/arquitetura.md), [ADRs](docs/claude-stack/adr/), [plan](docs/claude-stack/plano-2026-11-29-triade-fase1.md), [progress](docs/claude-stack/progresso.md), [BPMN of the application](docs/claude-stack/bpmn-2026-12-03/README.md). |

Roles: **user** (signed in, waiting for access), **moderator** (videos; format, durations and voice settings) and
**admin** (everything: settings, API keys, users, themes, channels and their content).

## Requirements

- Docker with Compose v2
- Node.js 24.15 or newer (only to run the API, the web panel or the tests on the host)
- A Google Cloud project with an OAuth client ("Web application") and the **YouTube Data API v3** enabled (needed to
  connect YouTube channels, and for Google sign-in in production; entered in the panel, not in `.env`)
- Free keys entered later in the panel: at least one AI provider (Gemini, Groq, Cerebras, OpenRouter...) and Pexels

## Install

```sh
cp .env.example .env
# Fill in SESSION_SECRET, TOKEN_ENCRYPTION_KEY and FACTORY_API_KEY:
openssl rand -base64 48   # SESSION_SECRET
openssl rand -base64 32   # TOKEN_ENCRYPTION_KEY
openssl rand -hex 32      # FACTORY_API_KEY
# Keep LOCAL_MODE=true for local use (no sign-in); ADMIN_EMAILS is optional.
mkdir -p data/videos data/factory   # shared folders, owned by your user (uid 1000 in the containers)
```

**Local mode** (`LOCAL_MODE=true`, the default of `docker-compose.yaml`): there is no sign-in. Open
http://127.0.0.1:8180 and you are the built-in local admin (its e-mail is the first `ADMIN_EMAILS` entry, or
`local@triade.local`). The API refuses to start in local mode under `NODE_ENV=production` or with any `APP_ORIGINS` /
`PUBLIC_URL` host that is not loopback (127.0.0.1, localhost, ::1). Writes still need the panel's Origin.

**The Google OAuth client** is not in `.env`: an admin enters the client id and secret in **Settings > Google
sign-in & YouTube** (stored encrypted with `TOKEN_ENCRYPTION_KEY`). It is needed to connect YouTube channels (also in
local mode) and for Google sign-in. That section shows what to register in Google Cloud > APIs & Services >
Credentials, on the OAuth client:

- **Authorized JavaScript origins:** the panel origin(s) (`APP_ORIGINS`): `http://127.0.0.1:8180` (compose),
  `http://127.0.0.1:5180` (Vite dev server), and `https://<your domain>` in production.
- **Authorized redirect URIs:** `PUBLIC_URL/api/channels/oauth/callback`, e.g.
  `http://127.0.0.1:8180/api/channels/oauth/callback`.
- OAuth consent screen: while the app is in **Testing** mode, add the Google accounts that will sign in and own the
  channels as test users. YouTube tokens of an app in Testing mode last 7 days: the panel warns 2 days before, and
  an admin reconnects the channel.

The panel reads the Google client id at runtime from `GET /api/auth/config`, so the web build needs no variable.

## Run

Everything in Docker (panel on http://127.0.0.1:8180):

```sh
docker compose up -d --build            # db, migrate, api, web and factory
docker compose up -d --build db api web # without the factory (videos then stop at RENDER)
docker compose logs -f api
```

Or the database in Docker and the rest on the host, with hot reload (panel on http://127.0.0.1:5180, which proxies
`/api` to the API on 127.0.0.1:3340):

```sh
docker compose up -d db
cd api && npm ci && npm run db:migrate && npm run build && npm run db:seed && npm run start:dev
cd web && npm ci && npm run dev
docker compose up -d factory            # optional, on 127.0.0.1:8191 (FACTORY_URL in .env)
```

Do not run the API on the host and the `api` container at the same time: both use port 3340.

Local ports (loopback only): web 8180, Vite dev server 5180, api 3340, Postgres 5440, factory 8191.

## First admin

**Local mode:** nothing to do; you are the local admin as soon as you open http://127.0.0.1:8180.

**With sign-in (production, or `LOCAL_MODE=false`):** a Google account listed in `ADMIN_EMAILS` becomes admin when it
signs in. Without it, while no admin exists, the API prints a one-time code in its log when it starts:

```sh
docker compose logs api | grep "First-admin setup code"
```

1. Open the panel. With no Google client yet, the setup screen asks for the setup code, the Google client id and
   secret, and shows the origins and redirect URI to register in Google Cloud. Saving checks the code without using it
   up.
2. The "Sign in with Google" button appears: sign in, then enter the same code on the "Become the first admin" screen.

The code is used up when it is claimed (5 attempts a minute per IP). Lost it? Restart the API to get a new one. After
that, admins give roles in **Users**: new accounts wait as "user" until promoted to moderator or admin.

## Make the first video

1. **Settings > Google sign-in & YouTube** (admin): enter the Google OAuth client id and secret, and register the
   origins and redirect URI it shows in Google Cloud (see Install).
2. **Settings > API keys** (admin): add a key for at least one AI provider and for **Pexels**, and press "Test key".
   Settings > AI for scripts sets the provider order and models.
3. **Settings > Video:** the default voice is Edge TTS `en-US-AriaNeural`; pick a voice in the channel's language
   (for example `pt-BR-FranciscaNeural`). Kokoro needs a Kokoro server, which the compose files do not run yet.
4. **Themes > + New** (admin) registers a channel in steps, each one saved: **Theme** (a broad subject, such as Sport),
   **Channel** (its name; the AI can suggest one), **Content** (the rules every script follows, called `north` in the code
   and the API; write a prompt describing the channel and **Generate content** has the free AI fill every field, folded
   under **All fields** to adjust, [ADR 0026](docs/claude-stack/adr/0026-conteudo-do-canal-por-prompt.md)), **References** (**Find reference videos**, then **Watch videos** to see them, so that automatic
   videos have something to model, [ADR 0022](docs/claude-stack/adr/0022-videos-de-referencia-para-nicho-feito-a-mao.md))
   and **YouTube**. **Continue setup** resumes a channel that has no content yet. **Find one for me** goes to
   Discovery, where **Create channel** and then **Set up channel** lead into the same steps.
5. **Connect the YouTube account** (admin), in the setup or in the channel's **Settings** tab: type the language, sign in
   to Google with the account that owns the YouTube channel and allow access. A channel takes one account at a time.
   It can wait: **Start making videos** begins a channel with just a language
   ([ADR 0027](docs/claude-stack/adr/0027-pagina-e-videos-antes-de-conectar.md)). Videos are made (asked by hand;
   automatic ones start after connecting) and stay as **Waiting for YouTube**; connecting uploads them, private, up to
   the daily cap.
6. **The channel** (Themes, then its name), **Videos** tab (a rendered video plays on its own page, with **Download the MP4**,
   before and after YouTube): **Generate new video** makes one right away from the next
   outlier video of its references, with nothing to type (or "Write a topic by hand"). The list refreshes by itself until
   the video is uploaded as private, with a link to YouTube. A failed video shows the reason; staff can Retry or
   Cancel it, and an admin can Delete it (only here: the copy on YouTube stays).

**Themes**, the first screen, shows what needs you (topics waiting for approval and accounts to reconnect) and every
theme with its channels. Each channel has two tabs: **Videos** and **Settings** (name and theme, YouTube account and
identity, content and its versions, reference videos, name ideas). When Google refuses the connection or it runs out,
the **Settings** tab turns red on every tab of that channel and the tree shows **Connection failed**. A channel is what
is called `niche` in the code, the API and the database; where it publishes is the `youtube_channels` row, with or
without a YouTube account yet; the video's own subject (`theme` in the code) shows as **topic**. Settings is the icon
on the right of the menu; Users is a tab of Settings.

## Architecture

```
browser ──▶ web (SPA + /api proxy) ──▶ api (NestJS + in-process worker) ──▶ Postgres 18
                                            │                └──▶ factory (MoneyPrinterTurbo, internal only)
                                            └──▶ Google Sign-In, YouTube Data API, free AI providers
```

| Folder | What it is |
|---|---|
| `api/` | NestJS 12 API under `/api`: Google sign-in and sessions, roles, settings, encrypted API keys, themes, channels (`niche` in the code) and their versioned content, their YouTube connections (OAuth), videos and the Postgres job queue (SCRIPT → RENDER → UPLOAD). Prisma 7. |
| `web/` | React 19 + Vite + React Router + Tailwind 4 panel, in English. `web/server/server.mjs` serves the build and proxies `/api` in the container. |
| `factory/` | The MoneyPrinterTurbo image (tag `v1.3.11`, commit checked at build time), API only, non-root. |
| `docker/` | Postgres init script (creates the `triade_test` database). |
| `docs/claude-stack/` | Engineering docs in Portuguese: [architecture](docs/claude-stack/arquitetura.md), [ADRs](docs/claude-stack/adr/), [plan](docs/claude-stack/plano-2026-11-29-triade-fase1.md), [progress](docs/claude-stack/progresso.md), [BPMN of the application](docs/claude-stack/bpmn-2026-12-03/README.md). |

Roles: **user** (signed in, waiting for access), **moderator** (videos; format, durations and voice settings) and
**admin** (everything: settings, API keys, users, themes, channels and their content).

## Requirements

- Docker with Compose v2
- Node.js 24.15 or newer (only to run the API, the web panel or the tests on the host)
- A Google Cloud project with an OAuth client ("Web application") and the **YouTube Data API v3** enabled (needed to
  connect YouTube channels, and for Google sign-in in production; entered in the panel, not in `.env`)
- Free keys entered later in the panel: at least one AI provider (Gemini, Groq, Cerebras, OpenRouter...) and Pexels

## Install

```sh
cp .env.example .env
# Fill in SESSION_SECRET, TOKEN_ENCRYPTION_KEY and FACTORY_API_KEY:
openssl rand -base64 48   # SESSION_SECRET
openssl rand -base64 32   # TOKEN_ENCRYPTION_KEY
openssl rand -hex 32      # FACTORY_API_KEY
# Keep LOCAL_MODE=true for local use (no sign-in); ADMIN_EMAILS is optional.
mkdir -p data/videos data/factory   # shared folders, owned by your user (uid 1000 in the containers)
```

**Local mode** (`LOCAL_MODE=true`, the default of `docker-compose.yaml`): there is no sign-in. Open
http://127.0.0.1:8180 and you are the built-in local admin (its e-mail is the first `ADMIN_EMAILS` entry, or
`local@triade.local`). The API refuses to start in local mode under `NODE_ENV=production` or with any `APP_ORIGINS` /
`PUBLIC_URL` host that is not loopback (127.0.0.1, localhost, ::1). Writes still need the panel's Origin.

**The Google OAuth client** is not in `.env`: an admin enters the client id and secret in **Settings > Google
sign-in & YouTube** (stored encrypted with `TOKEN_ENCRYPTION_KEY`). It is needed to connect YouTube channels (also in
local mode) and for Google sign-in. That section shows what to register in Google Cloud > APIs & Services >
Credentials, on the OAuth client:

- **Authorized JavaScript origins:** the panel origin(s) (`APP_ORIGINS`): `http://127.0.0.1:8180` (compose),
  `http://127.0.0.1:5180` (Vite dev server), and `https://<your domain>` in production.
- **Authorized redirect URIs:** `PUBLIC_URL/api/channels/oauth/callback`, e.g.
  `http://127.0.0.1:8180/api/channels/oauth/callback`.
- OAuth consent screen: while the app is in **Testing** mode, add the Google accounts that will sign in and own the
  channels as test users. YouTube tokens of an app in Testing mode last 7 days: the panel warns 2 days before, and
  an admin reconnects the channel.

The panel reads the Google client id at runtime from `GET /api/auth/config`, so the web build needs no variable.

## Run

Everything in Docker (panel on http://127.0.0.1:8180):

```sh
docker compose up -d --build            # db, migrate, api, web and factory
docker compose up -d --build db api web # without the factory (videos then stop at RENDER)
docker compose logs -f api
```

Or the database in Docker and the rest on the host, with hot reload (panel on http://127.0.0.1:5180, which proxies
`/api` to the API on 127.0.0.1:3340):

```sh
docker compose up -d db
cd api && npm ci && npm run db:migrate && npm run build && npm run db:seed && npm run start:dev
cd web && npm ci && npm run dev
docker compose up -d factory            # optional, on 127.0.0.1:8191 (FACTORY_URL in .env)
```

Do not run the API on the host and the `api` container at the same time: both use port 3340.

Local ports (loopback only): web 8180, Vite dev server 5180, api 3340, Postgres 5440, factory 8191.

## First admin

**Local mode:** nothing to do; you are the local admin as soon as you open http://127.0.0.1:8180.

**With sign-in (production, or `LOCAL_MODE=false`):** a Google account listed in `ADMIN_EMAILS` becomes admin when it
signs in. Without it, while no admin exists, the API prints a one-time code in its log when it starts:

```sh
docker compose logs api | grep "First-admin setup code"
```

1. Open the panel. With no Google client yet, the setup screen asks for the setup code, the Google client id and
   secret, and shows the origins and redirect URI to register in Google Cloud. Saving checks the code without using it
   up.
2. The "Sign in with Google" button appears: sign in, then enter the same code on the "Become the first admin" screen.

The code is used up when it is claimed (5 attempts a minute per IP). Lost it? Restart the API to get a new one. After
that, admins give roles in **Users**: new accounts wait as "user" until promoted to moderator or admin.

## Make the first video

1. **Settings > Google sign-in & YouTube** (admin): enter the Google OAuth client id and secret, and register the
   origins and redirect URI it shows in Google Cloud (see Install).
2. **Settings > API keys** (admin): add a key for at least one AI provider and for **Pexels**, and press "Test key".
   Settings > AI for scripts sets the provider order and models.
3. **Settings > Video:** the default voice is Edge TTS `en-US-AriaNeural`; pick a voice in the channel's language
   (for example `pt-BR-FranciscaNeural`). Kokoro needs a Kokoro server, which the compose files do not run yet.
4. **Themes > + New** (admin) registers a channel in steps, each one saved: **Theme** (a broad subject, such as Sport),
   **Channel** (its name; the AI can suggest one), **Content** (the rules every script follows, called `north` in the code
   and the API; write a prompt describing the channel and **Generate content** has the free AI fill every field, folded
   under **All fields** to adjust, [ADR 0026](docs/claude-stack/adr/0026-conteudo-do-canal-por-prompt.md)), **References** (**Find reference videos**, then **Watch videos** to see them, so that automatic
   videos have something to model, [ADR 0022](docs/claude-stack/adr/0022-videos-de-referencia-para-nicho-feito-a-mao.md)),
   **YouTube** and **Page**. **Continue setup** resumes a channel that has no content yet. **Find one for me** goes to
   Discovery, where **Create channel** and then **Set up channel** lead into the same steps.
5. **Connect the YouTube account** (admin), in the setup or in the channel's **Settings** tab: type the language, sign in
   to Google with the account that owns the YouTube channel and allow access. A channel takes one account at a time.
   It can wait: **Create the page** or **Start making videos** begins a channel with just a language
   ([ADR 0027](docs/claude-stack/adr/0027-pagina-e-videos-antes-de-conectar.md)). The page can go online and videos are
   made (asked by hand; automatic ones start after connecting) and stay as **Waiting for YouTube**; connecting posts them,
   private, up to the daily cap.
6. **The channel** (Themes, then its name), **Videos** tab (a rendered video plays on its own page, with **Download the MP4**,
   before and after YouTube): **Generate new video** makes one right away from the next
   outlier video of its references, with nothing to type (or "Write a topic by hand"). The list refreshes by itself until
   the video is uploaded as private, with a link to YouTube. A failed video shows the reason; staff can Retry or
   Cancel it, and an admin can Delete it (only here: the copy on YouTube stays).

The panel follows theme › channel › page ([ADR 0025](docs/claude-stack/adr/0025-tema-canal-e-pagina-em-menos-telas.md)).
**Themes**, the first screen, shows what needs you (videos to watch and publish, topics waiting for approval, accounts
to reconnect) and every theme with its channels. Each channel has three tabs: **Videos**, **Sales page** and
**Settings** (name and theme, YouTube account and identity, content and its versions, reference videos, name ideas). When Google refuses the connection or it runs out, the
**Settings** tab turns red on every tab of that channel and the tree shows **Connection failed**. A
channel is what is called `niche` in the code, the API and the database; where it publishes is the `youtube_channels`
row, with or without a YouTube account yet; the video's own subject (`theme` in the code) shows as **topic**. Guide and Settings are the icons on the right of
the menu; Users is a tab of Settings.

## Discovery: find themes automatically

Discovery searches broad seed topics on YouTube, in English, Portuguese and Spanish, for recent videos that got far
more views than their own channel usually gets (outliers: views ÷ the median of the channel's last 20 videos, 3× by
default). Each seed × language becomes a ranked candidate with its best outlier videos and, when an AI key is set, a
draft channel and content written by the free AI (it models the format, never copies content). See
[ADR 0015](docs/claude-stack/adr/0015-descoberta-de-nichos-por-outliers.md).

1. **Get a YouTube Data API key** in the same Google Cloud project as the OAuth client: APIs & Services > Library >
   enable **YouTube Data API v3**; then APIs & Services > Credentials > Create credentials > **API key**. Edit the key
   and, under API restrictions, restrict it to **YouTube Data API v3**.
2. **Settings > API keys > YouTube Data API** (admin): paste the key and press "Test key" (spends 1 unit).
3. **Themes > + New > Find one for me > Run now.** The page shows progress and refreshes by itself. Turn a candidate
   into a channel with **Create channel** (the channel and its first content version are created from the draft, and stay
   editable), then **Set up channel** to put it in a theme; or **Dismiss** it. The **Topic** select lists the candidates
   of one searched seed, or of all of them, which is the default; it works together with the language and status filters.

Quota: a Google Cloud project has 10,000 YouTube units a day, shared with video uploads (about 1,600 each). A search
costs 100 units; reading videos, channels and playlists costs 1 per call (videos and channels up to 50 per call).
One seed × language costs about 100 to 200 units, so the default budget of 3,000 units per run covers about 15 of
the 45 default pairs; the next run starts with the pairs searched least recently, and channels measured in the last
7 days are reused for free. **Settings > Discovery** sets the seeds, languages, ratio, window, units per run (at most
9,000) and the weekly run (Mondays 06:00 UTC, on by default, skipped while there is no key). When YouTube's daily quota
runs out mid-run, the run ends with what it found; the quota resets at midnight Pacific time.

## Automatic videos from outliers

With **Settings > Automation > Automation mode** on **Automatic**, nobody types a topic: every 10 minutes Tríade looks
at each connected channel and, when it is due, takes the next unused outlier video of its references (the ones Discovery
found) and asks the free AI for an original topic that uses the same angle, in the channel's language. The topic
becomes a video at once. In **Suggest** mode the topic waits on the channel (and shows under **Needs you**) until staff press **Make this video** or
**Dismiss**; **Direct** turns the automation off. The pace is the weekly range in Settings (2 to 3 videos a week by
default), and the **Automation** card on Videos says when each channel gets its next video, or why it gets none. Only
the idea of an outlier is reused: the script, the narration and the footage are always new. See
[ADR 0017](docs/claude-stack/adr/0017-temas-automaticos-a-partir-de-outliers.md).

## Channel identity

In its **Settings** tab, each connected channel has an **Identity**: its own narration
voice, a tagline, the "About" text, the sentence that closes every video and three colours. **Create identity** asks
the free AI for it from the channel name and its content; **Edit identity** changes it by hand. From then on the
sign-off is the last sentence of every script and the tagline the last line of every description. The avatar and the
banner are drawn from the name and the colours and downloaded (800×800 and 2560×1440) to upload in YouTube
Studio > Customisation. A new identity also takes a **stock photo** for their background, searched on Pexels (or on
Pixabay when there is no Pexels key) with a term the AI gives; **Change photo** searches others and **Remove photo**
goes back to the colours. With a photo the files are JPEG, else PNG.
[ADR 0028](docs/claude-stack/adr/0028-foto-na-identidade.md). See [ADR 0018](docs/claude-stack/adr/0018-identidade-do-canal.md).

### Factory build fails at `pip install` with `SSLEOFError`

Some home routers and ISPs answer `files.pythonhosted.org` (where PyPI serves its packages) with a filter address
instead of PyPI's real servers, so every package download breaks during the TLS handshake. Check it with
`getent ahostsv4 files.pythonhosted.org`: PyPI's addresses start with `151.101.`. If yours differs, change the DNS
server of the machine or router (for example 1.1.1.1), or pin the name to a real address for this build only:

```sh
docker build --add-host files.pythonhosted.org:151.101.0.223 -t triade-factory:dev factory
```

## Test

```sh
docker compose up -d db                         # the integration tests use the triade_test database
cd api && npm test                              # unit, then integration (real Postgres)
cd api && npm run typecheck && npm run lint
cd web && npm test && npm run typecheck && npm run lint && npm run build
cd factory && python3 -m unittest               # the factory entry point
```

The integration tests use test doubles for Google, YouTube, the AI providers and the factory (no network). The
end-to-end test `api/test/integration/pipeline.int.spec.ts` drives a video through the HTTP API from niche and channel
to SCRIPT, RENDER and UPLOAD, ending as a private upload.

## Configuration

All variables are documented in [`.env.example`](.env.example). In short:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection |
| `APP_ORIGINS`, `PUBLIC_URL` | Panel origin(s) allowed to call the API; public URL used for the OAuth redirect |
| `LOCAL_MODE` | No sign-in, every request is the local admin (loopback only, never production; default `true` in `docker-compose.yaml`) |
| `ADMIN_EMAILS` | Optional: Google accounts that become admin when they sign in (the first one is also the local admin) |
| `SESSION_SECRET` | HMAC secret (OAuth state, rate limits) |
| `TOKEN_ENCRYPTION_KEY` | AES-256-GCM key for the YouTube tokens and the API keys stored in the database |
| `FACTORY_URL`, `FACTORY_API_KEY` | The video factory and its shared secret |
| `VIDEOS_DIR`, `FACTORY_KEYS_FILE` | The shared videos folder and the stock-footage keys file |
| `WORKER_ENABLED`, `WORKER_POLL_MS` | The in-process video queue worker |

Third-party keys (AI providers, Pexels, Pixabay) and the Google OAuth client are never in the environment: an admin
enters them in the panel (Settings), stored encrypted. A leftover `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in the
environment is ignored.

## Deploy on Coolify

1. Create a resource from this Git repository with the **Docker Compose** build pack and the file
   `docker-compose.prod.yaml`.
2. Give a domain only to the **web** service, port 8080 (e.g. `https://triade.<ip>.sslip.io`). The api, the
   database and the factory have no public port.
3. Set the variables (runtime only; do not set `NODE_ENV`, never set `LOCAL_MODE`): `POSTGRES_PASSWORD`,
   `APP_ORIGINS` and `PUBLIC_URL` (both `https://<your domain>`), `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`,
   `FACTORY_API_KEY` and, optionally, `ADMIN_EMAILS`.
4. In Google Cloud add `https://<your domain>` as an authorized JavaScript origin and
   `https://<your domain>/api/channels/oauth/callback` as an authorized redirect URI.
5. Deploy. The `migrate` service applies the migrations and the seed before the API starts. Read the setup code in
   the api logs, open the panel and save the Google client with it on the setup screen, then sign in with Google and
   claim the code (or sign in with an `ADMIN_EMAILS` account), as in "First admin".

The API refuses to start with a missing or invalid variable and names it in the log (never the value).

## License

Private repository. MoneyPrinterTurbo is MIT licensed.
