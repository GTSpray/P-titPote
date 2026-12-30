<h1 align="center">
  <br>
  <a href="https://github.com/GTSpray/P-titPote"><img src="https://github.com/GTSpray/P-titPote/blob/main/assets/ptitpote.png?raw=true" width="150px" alt="P'tit Pote Discord Bot"></a>
  <br>
  P'tit Pote Discord Bot
  <br>
</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/node-≥26.x-green.svg"></a>
  <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/docker-ready-blue.svg"></a>
</p>

---

## About

**P'tit Pote** is a Discord bot for polls, reusable message aliases, event based
triggers, reminders, per-channel link sanitizing, and a few utility commands. It is built with TypeScript, Express,
Discord.js, MariaDB, and MikroORM.

The documentation is split for two audiences:

| Audience       | Goal                                        | Where to look                                                                         |
| -------------- | ------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Bot users**  | Learn how to use slash commands on a server | [User docs site](https://gtspray.github.io/P-titPote/) / [`docs/usage/`](docs/usage/) |
| **Developers** | Set up, run, test, and extend the bot       | This README and [`docs/`](docs/)                                                      |

---

## Using the bot

These guides are for server members and moderators. They describe command
workflows, permissions, and expected bot behavior — not the codebase.

**Published docs:** [https://gtspray.github.io/P-titPote/](https://gtspray.github.io/P-titPote/)

The site home is sourced from [`docs/usage/README.md`](docs/usage/README.md).

> **Document commands.** Every user-facing slash command must have an up-to-date
> guide under [`docs/usage/`](docs/usage/). When you add or change a command’s
> Discord UX (copy, buttons, modals, permissions, limits), update the matching
> usage doc and its playback scenarios (JSON + GIF/WebM via `make docs`).
> Undocumented commands are incomplete features. After changing guides or media,
> rebuild the site with `make docs-site` (GitHub Pages deploys from `site/` on
> `main`; enable **Settings → Pages → GitHub Actions** if needed).

- [`docs/usage/README.md`](docs/usage/README.md) — user docs home / command index
- [`docs/usage/poll/poll.md`](docs/usage/poll/poll.md) — create polls, vote, and view reports
- [`docs/usage/alias/alias.md`](docs/usage/alias/alias.md) — store, post, and remove reusable message aliases
- [`docs/usage/trigger/trigger.md`](docs/usage/trigger/trigger.md) — event-driven automations (currently join: welcome message or welcome role)
- [`docs/usage/remind/remind.md`](docs/usage/remind/remind.md) — bump forgotten threads after idle days
- [`docs/usage/sanitize/sanitize.md`](docs/usage/sanitize/sanitize.md) — clean tracking from links in selected channels
- [`docs/usage/gimme/gimme.md`](docs/usage/gimme/gimme.md) — otter image, emoji gallery, and version

---

## Developing P'tit Pote

### Prerequisites

- [Node.js](https://nodejs.org/en/download/) (v26 or newer)
- [Docker](https://www.docker.com/) or [Podman](https://podman.io/)
- A [Discord application](https://discord.com/developers/applications) (with bot + commands enabled)

### Quick start

#### 1. Clone and install

```bash
git clone https://github.com/GTSpray/P-titPote.git
cd P-titPote
npm install
```

#### 2. App credentials

Get your application credentials from the Discord Developer Portal:

- **APP_ID**
- **BOT_TOKEN**
- **PUBLIC_KEY**
- **BOT_OWNER_ID** (optional — your Discord user ID; receives a DM when the
  API and/or gateway start)

Copy `.env.sample` to `.env` and fill in your values:

```env
APP_ID=your_app_id
BOT_TOKEN=your_bot_token
PUBLIC_KEY=your_public_key
BOT_OWNER_ID=your_discord_user_id # optional
LOCALTUNNEL_SUBDOMAIN=your_subdomain # optional for development
```

#### 3. Discord scopes and permissions

Required scopes:

- `applications.commands`
- `bot` (with Send Messages enabled)

Required permissions:

- Manage Messages
- Manage Roles (for `/trigger` welcome roles — required, or Discord returns
  `Missing Access` when assigning roles)
- Send Messages
- Attach Files
- Use external Emojis

The bot’s role must also sit **above** any welcome role in
Server Settings → Roles.

Also enable the privileged **Server Members Intent** in the Discord Developer
Portal so join triggers receive `GuildMemberAdd` events, and the privileged
**Message Content Intent** so `/sanitize` can read guild message text.

For more details, see [Discord's getting started guide](https://docs.discord.com/developers/quick-start/getting-started).

### Local development (tunnel)

If developing locally, expose your dev environment to the internet so Discord
can reach the interactions endpoint. Two main tunnel options:

#### Using Localtunnel

> Set `LOCALTUNNEL_SUBDOMAIN` in your `.env` to reserve your subdomain (see [localtunnel status page](https://status.loca.lt/)).

For example, if you set `LOCALTUNNEL_SUBDOMAIN=my-bot`, you will get a URL like
`https://my-bot.loca.lt`.

Go to your Discord app **General Information** > **Interactions Endpoint URL**
and paste the tunnel URL with `/interactions` appended, e.g.:

```
https://my-bot.loca.lt/interactions
```

Click **Save Changes**.

#### Using ngrok

Alternatively, update your `docker-compose.local.yml` for ngrok:

```yaml
services:
  localtunnel:
    image: ngrok/ngrok:alpine
    environment:
      NGROK_AUTHTOKEN: '...'
    command: 'http api:3000'
    build: !reset null
    ports:
      - '4040:4040'
    expose:
      - '4040'
```

Copy your ngrok HTTPS forwarding URL and set it as your Interactions Endpoint as
above.

### Running the project

#### Production

```bash
make start      # Start the bot (prod; registers slash commands on API startup)
make register   # Re-register slash commands manually
make stop       # Stop the bot
```

#### Development

```bash
make dev             # Run in dev container (builds TypeScript once first)
make tsc             # Rebuild TypeScript on source/config changes
make test            # Run test suite
make testw           # Run test suite in watch mode
make docs       # Regenerate usage doc scenario GIFs and WebMs
make docs-site  # Build the VitePress user docs site
npm run build        # Transpile TypeScript locally after npm install
```

> When developing, after running `make dev`, run `make install` inside the
> development container to install dev dependencies before running tests.

Preview the user docs locally with `cd site && npm run dev` (after `npm ci` in
`site/`).

### Technical documentation

These guides describe architecture, services, and implementation details:

- [`docs/interactions.md`](docs/interactions.md) — Discord HTTP interaction dispatch, handlers, and troubleshooting
- [`docs/alias.md`](docs/alias.md) — alias command validation, persistence, permissions, and troubleshooting
- [`docs/trigger.md`](docs/trigger.md) — trigger automations (event-driven; join today), persistence, and gateway execution
- [`docs/gimme.md`](docs/gimme.md) — gimme utility command dispatch, emoji extraction, and troubleshooting
- [`docs/poll.md`](docs/poll.md) — poll modal/button lifecycle, persistence, reports, and troubleshooting
- [`docs/remind.md`](docs/remind.md) — thread idle reminders, periodic loop, and soft-delete cleanup
- [`docs/sanitize.md`](docs/sanitize.md) — per-channel URL sanitizer, gateway rewrite, and troubleshooting
- [`docs/gateway.md`](docs/gateway.md) — Discord Gateway service lifecycle, events, and troubleshooting
- [`docs/database.md`](docs/database.md) — MikroORM/MariaDB entities, migrations, tests, and runbook
- [`docs/testing.md`](docs/testing.md) — Vitest setup, TypeScript lint gate, database isolation, mocks, and troubleshooting
- [`docs/logging.md`](docs/logging.md) — Winston log format, transports, correlation, and troubleshooting
- [`docs/release.md`](docs/release.md) — semantic-release, dependency updates, GHCR image publishing, and container runbook
- [`docs/documentation.md`](docs/documentation.md) — user docs source, media captures, VitePress build, and GitHub Pages deployment

Contributor conventions for agents and maintainers live in [`AGENTS.md`](AGENTS.md).

### Testing

All tests live in `tests/` and run with [Vitest](https://vitest.dev/).

```bash
make test   # run the full suite
make testw  # watch mode
```

When adding features or fixing bugs, add matching `.test.ts` files under
`tests/` and keep the suite green before proposing major changes. See
[`docs/testing.md`](docs/testing.md) for the test database setup, TypeScript
lint gate, shared mocks, custom matchers, CI reporter behavior, and common
troubleshooting notes.

### Project structure

```
P-titPote/
├── src/
│   ├── api.ts                   # Express server
│   ├── gateway.ts               # Discord WS gateway entrypoint
│   ├── register.ts              # Manual register CLI (also on API startup)
│   ├── logger.ts                # Winston logging setup
│   ├── mikro-orm.config.ts      # MikroORM/MariaDB config
│   ├── commands/                # Discord slash commands
│   ├── gateway/                 # WS handlers
│   ├── db/                      # Database entities
│   ├── utils/                   # Helper utils
│   └── migrations/              # Database migrations
├── docs/
│   ├── usage/                   # End-user command guides
│   ├── interactions.md          # HTTP interactions dispatch guide
│   ├── alias.md                 # Alias command technical guide
│   ├── trigger.md               # Trigger technical guide
│   ├── gimme.md                 # Gimme command technical guide
│   ├── poll.md                  # Poll workflow technical guide
│   ├── remind.md                # Thread remind technical guide
│   ├── sanitize.md              # URL sanitizer technical guide
│   ├── gateway.md               # Gateway service technical guide
│   ├── database.md              # Database and migration runbook
│   ├── testing.md               # Vitest, lint, and test infrastructure guide
│   ├── logging.md               # Logging and observability guide
│   ├── release.md               # Release, dependency update, and container image runbook
│   └── documentation.md         # User docs site and publishing workflow
├── site/                        # VitePress user docs (GitHub Pages)
├── tests/                       # Vitest tests
├── docker/                      # Docker config/scripts
├── Makefile                     # Automation
├── docker-compose.yml           # Production Compose setup
├── docker-compose.dev.yml       # Dev Compose setup
├── package.json                 # Dependencies & scripts
└── tsconfig.json                # TypeScript config
```

#### Request flow

- `GET /health` returns an empty JSON response for service health checks.
- `POST /interactions` verifies Discord signatures with `PUBLIC_KEY` before
  dispatching slash commands, buttons, or modal submissions.
- Request IDs are added to `x-request-id` and included in structured logs.

Keep `express.json()` after the `/interactions` route. Discord signature
verification depends on the raw request body handled by `verifyKeyMiddleware`.
See [`docs/interactions.md`](docs/interactions.md) for dispatch registries, CTA
`custom_id` routing, permission checks, and troubleshooting.

### Database management

Use the Makefile targets for the common MariaDB/MikroORM tasks:

```bash
make db-check   # Check whether migrations match the schema
make db-up      # Apply pending migrations
make db-down    # Roll back one migration step
make db-dump    # Create a database dump
make db-sh      # Open a shell in the database container
```

The MikroORM CLI reads the compiled config from `dist/`, so build before running
CLI commands manually. Pending migrations also run automatically when the API
process starts (`api` or `both`; `orm.migrator.up()` in `initORM`). The
dedicated `gateway` process does not migrate. See
[`docs/database.md`](docs/database.md) for the entity map, migration workflow,
test database behavior, and troubleshooting notes.

---

## Resources

- [Discord API Docs](https://discord.com/developers/docs/intro)
- [Discord Developers server (support)](https://discord.gg/discord-developers)
- [Community resources](https://discord.com/developers/docs/topics/community-resources)
- [Localtunnel](https://github.com/localtunnel/localtunnel)
- [MikroORM Documentation](https://mikro-orm.io/)
- [discord.js Documentation](https://discord.js.org/)

## License

MIT – see [LICENSE](LICENSE)
