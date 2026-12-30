# Database and migration workflow

P'tit Pote stores guild-scoped command state in MariaDB through MikroORM. The
database is used by aliases, polls, triggers, thread reminders, per-channel URL
sanitizer opt-in, and the gateway `GuildCreate` handler (which ensures a
`DiscordGuild` row exists).

## Runtime architecture

- `src/mikro-orm.config.ts` is the shared MikroORM config for application and CLI
  commands.
- `src/db/db.ts` initializes one cached `MikroORM` instance and, by default,
  applies pending migrations with `orm.migrator.up()` before returning.
  `src/api.ts` calls `initORM` with migrations enabled (so `both` mode
  migrates once via the API import). The gateway process also calls `initORM`
  but with `migrate: false`, which avoids concurrent `migrator.up()` when
  Compose starts separate `api` and `gateway` containers. The API waits for
  that init before listening. HTTP interaction handlers and the gateway
  `GuildCreate` handler fork an entity manager for scoped work.
- `src/db/services/discordGuild.service.ts` exposes `findOrCreateGuild` used by
  gateway `GuildCreate` and by CTA handlers that need a guild row before they
  persist guild-scoped state.
- Production and development Compose files run MariaDB `12.0.2-noble` as the
  `database` service. Data is persisted in the `mysqldbdata` volume.
- The app connects with the `.env` database variables:
  `DB_HOST`, `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD`, and
  `MARIADB_TCP_PORT`.

The MikroORM CLI loads the compiled config from `dist/src/mikro-orm.config.js`,
and migrations are configured at `dist/src/migrations`. Build TypeScript before
running CLI commands directly outside the Makefile.

```bash
npm run build
npx mikro-orm migration:check
```

## Data model

All persisted entities extend `EntityBase`, which adds:

- UUID primary keys;
- `createdAt` and `updatedAt` timestamps;
- `deletedAt` with the default `excludeDeleted` filter.

The `deletedAt` field is part of uniqueness constraints for guilds, aliases,
poll responses, and thread reminders. This lets soft-deleted records keep
historical values while active rows still enforce uniqueness.

| Entity               | Purpose                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `DiscordGuild`       | One row per Discord guild, owning aliases, polls, triggers, reminders, and sanitizer opt-in. |
| `MessageAliased`     | Reusable alias text scoped to a guild and alias name.                                        |
| `GuildTrigger`       | Named trigger header (`kind`, `enabled`, soft-delete). Max 10 non-deleted per guild.         |
| `TriggerMessage`     | Welcome-message config (`channelId`, `message`) OneToOne with `GuildTrigger`.                |
| `TriggerRole`        | Welcome-role config (`roleId`) OneToOne with `GuildTrigger`.                                 |
| `Poll`               | Poll title, optional voting role, publication date, and close date.                          |
| `PollStep`           | Ordered poll questions and optional descriptions.                                            |
| `PollChoice`         | Ordered selectable answers for a poll question.                                              |
| `PollResp`           | One member's answer for one poll step, either a choice or free text.                         |
| `ThreadRemind`       | One idle-bump reminder for a Discord thread, with owner, threshold, and next due time.       |
| `ChannelUrlSanitize` | Per-channel URL sanitizer opt-in. Presence of an active row means the channel is enabled.    |

Command handlers must keep lookups guild-scoped. Prefer
`findOrCreateGuild` from `discordGuild.service.ts` when a handler needs an
existing-or-new `DiscordGuild`. CTA handlers that create aliases, polls,
triggers, or reminders use `em.fork()` and query through `DiscordGuild.guildId`
before reading or mutating records.

`findOrCreateGuild` is intentionally a small entity-manager helper: it looks up
an active `DiscordGuild` by `guildId`, persists a new managed entity when none
exists, and leaves `flush()` to the caller. This lets CTA handlers flush the
guild row with the rest of their command state, while the gateway `GuildCreate`
handler flushes immediately after the backfill row is created.

### Thread reminder records

`ThreadRemind` rows are owned by `DiscordGuild.threadReminds` and are created by
the `/remind` CTA flow. Important columns and constraints:

- `server_id` references `discord_guild.id`, keeping reminders guild-scoped.
- `thread_id`, `owner_user_id`, and `last_bump_message_id` store Discord snowflakes
  as `varchar(50)`.
- `idle_days` stores the validated 1-30 day threshold.
- `next_tick_at` is indexed because the API-side reminder loop queries due rows
  with `nextTickAt <= now` every ten minutes.
- Unique `(thread_id, deleted_at)` enforces one active reminder per thread while
  still allowing a moderator or owner to turn a reminder off and create a new one
  later.

When the loop finds that the bot left a guild, a thread disappeared, or a thread
was archived, it soft-deletes the matching reminders instead of deleting rows.
See [`docs/remind.md`](remind.md) for the full runtime workflow and Discord REST
checks.

### Channel URL sanitizer records

`ChannelUrlSanitize` rows are owned by `DiscordGuild.channelUrlSanitizes` and
are created by `/sanitize on`. Important columns and constraints:

- `server_id` references `discord_guild.id`.
- `channel_id` stores the parent text-channel snowflake, never a thread id.
- Unique `(channel_id, deleted_at)` keeps one active opt-in per channel and
  still allows `/sanitize off` followed by a later `/sanitize on`.

See [`docs/sanitize.md`](sanitize.md) for the gateway rewrite flow.

## Migration workflow

Use the Makefile targets from the repository root when Docker is available:

```bash
make db-check   # Check whether applied migrations match the compiled schema
make db-up      # Apply pending migrations
make db-down    # Roll back one migration step
make db-dump    # Create a database dump from the database container
make db-sh      # Open a shell in the database container
```

Operational notes:

- Application startup applies pending migrations automatically via
  `orm.migrator.up()` inside `initORM`, but only from the API process (`api`
  mode, or `both` because it imports `api`). The dedicated `gateway` process
  never migrates, so parallel Compose containers cannot deadlock on DDL. Tests
  pass `migrate: false` and keep using SchemaGenerator instead.
- A `gateway`-only process therefore assumes the schema is already up to date
  (for example after an `api`/`both` start or `make db-up`).
- `make db-check`, `make db-up`, and `make db-down` remain available for manual
  inspection and ops; they execute the MikroORM CLI in the `api` container with
  the same `.env` database settings as the app.
- Migrations are not wrapped in a transaction (`transactional: false` in the
  config). Review destructive or multi-step migrations carefully and prefer
  additive changes when possible.
- Schema generator dumps are useful for review, but committed schema changes
  should be represented as migrations under `src/migrations/`.

### Reviewing generated migrations

MikroORM migrations are plain TypeScript files and should be reviewed as the
source of truth for schema changes. Before committing a database change:

1. build the project so the CLI reads the latest compiled config;
2. inspect the generated SQL in the migration file;
3. run `make db-check` against a disposable database when Docker is available.

Generated migrations can be narrower than an entity change. For example,
`Migration20261009074546` only renames the `poll_resp.poll_choice_id` foreign-key
constraint from `poll_resp_choice_id_foreign` to
`poll_resp_poll_choice_id_foreign`; it keeps the same column and `on delete set
null` behavior. Constraint-only migrations like this should still keep matching
`up` and `down` steps because production startup applies pending migrations
automatically from the API process.

At the time of writing, no MikroORM `.snapshot-*.json` file is tracked under
`src/migrations/`. If the CLI generates a snapshot during local work, treat it as
a review artifact unless the migration workflow is intentionally changing.

## Database dumps

`make db-dump` executes `/database/bin/db-dump` inside the `database` container.
The Compose mount maps `./docker/database/dumps` on the host to
`/database/dumps` in the container, so generated files stay outside the database
volume and are ignored by Git.

Each run creates or updates these files:

| Path under `docker/database/dumps/`   | Contents                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `sql/1_<database>_structure.sql`      | Schema-only dump from `mariadb-dump --no-data`.                                          |
| `sql/2_<database>_data.sql`           | Data-only dump with one insert per line and foreign key checks disabled around the load. |
| `<YYYY-MM-DD>_<HH:MM:SS>-dump.tar.gz` | Archive of the SQL files from that run.                                                  |

Constraints and restore notes:

- The SQL file names are stable and are overwritten by the next dump for the
  same database name. Keep the timestamped tarball when you need to retain a
  point-in-time snapshot.
- Do not commit dump artifacts. `docker/database/dumps` is ignored because the
  files may contain server data.
- There is no dedicated restore Make target. `make db-sh` opens a MariaDB shell
  as root for manual inspection or import.
- Compose also mounts `docker/database/dumps/sql` into
  `/docker-entrypoint-initdb.d`. The MariaDB image only reads that directory
  when initializing an empty data directory, so replaying those SQL files through
  the entrypoint requires a fresh database volume.

Example local inspection flow:

```bash
make dev
make db-check
make db-up
```

If you run CLI commands by hand instead of through Make, build first and ensure
the database container is reachable:

```bash
npm run build
npx mikro-orm schema:update --dump
```

## Tests

Vitest uses a separate MariaDB service named `dbtest` from
`docker-compose.dev.yml`.

- The test config lives in `tests/mkro-orm-test.config.ts`.
- It connects to database `ptitpotetest` with the test credentials from Compose.
- `tests/vitest.initdb.ts` drops and recreates the schema before the suite using
  MikroORM's schema generator, not the migration runner (`initORM(..., false)`).
- `tests/vitest.setup.ts` initializes the cached ORM once (also without
  migrations) and closes it after the suite.

This keeps tests isolated from the development database, but it also means a
migration can be wrong even when entity-based tests pass. Run `make db-check`
when changing entities or migrations. See [`docs/testing.md`](testing.md) for
the full Vitest setup, shared mocks, and test troubleshooting guide.

## Troubleshooting

- **CLI cannot find the MikroORM config:** run `npm run build` so
  `dist/src/mikro-orm.config.js` exists.
- **Connection refused or unknown host:** confirm the relevant Compose stack is
  running and `DB_HOST` matches the target service (`database` in app containers,
  `dbtest` for test config).
- **Commands work but data is missing after restart:** check whether the
  `mysqldbdata` volume was removed; the production database service stores state
  there.
- **Migration check fails after entity edits:** create or update a migration in
  `src/migrations/`, rebuild, then rerun `make db-check`.
- **Unexpected duplicate-key errors:** inspect soft-deleted rows. Active
  uniqueness depends on the `deletedAt` sentinel value from `EntityBase`.
- **Dump output is missing:** ensure the `database` container is running and the
  host `docker/database/dumps` directory is writable by Docker.
