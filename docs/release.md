# Release and container image workflow

P'tit Pote uses semantic-release for GitHub releases and publishes a versioned
runtime image to GitHub Container Registry when a new release is cut.

## Release pipeline

`.github/workflows/release.yml` runs on pushes to `main` and can be started
manually with `workflow_dispatch`:

1. `actions/checkout` fetches full history so semantic-release can inspect tags.
2. `actions/setup-node` installs Node.js 26 with the npm cache.
3. `npm ci` and `npm run bundle` create `ptitpote.tar.gz` from `dist/src` on the
   runner (no Compose stack).
4. `npx semantic-release` reads `.releaserc.json`, updates release metadata, and
   uploads `ptitpote.tar.gz` to the GitHub release as **JS distribution**.
5. If `package.json` changed version during semantic-release, a follow-up matrix
   job builds and pushes two architecture-specific images (not a single
   multi-arch manifest). `linux/amd64` builds on `ubuntu-latest`; `linux/arm64`
   builds natively on `ubuntu-24.04-arm` so `npm ci` inside the Dockerfile does
   not rely on QEMU emulation (which can crash Node with illegal-instruction
   errors). Both use GitHub Actions layer cache and check out the release
   commit SHA:

   ```text
   ghcr.io/gtspray/ptitpote:<version>-amd64   # linux/amd64
   ghcr.io/gtspray/ptitpote:<version>-arm64   # linux/arm64
   ```

There is no unprefixed `ghcr.io/gtspray/ptitpote:<version>` tag and no
`latest` tag. Pull the suffix that matches the host CPU.

## Versioning rules

`.releaserc.json` limits releases to `main` and formats tags as `v${version}`.
The explicit commit analyzer rules are:

| Commit type                       | Release impact |
| --------------------------------- | -------------- |
| `feat`                            | minor          |
| `fix`, `perf`, `refactor`, `test` | patch          |
| `chore`                           | patch          |
| `BREAKING CHANGE` notes           | major          |

Release notes group additional commit types such as `docs`, `ci`, and `style`,
but a Docker image is pushed only when semantic-release produces a new version.

## Dependency updates

Dependabot is configured in `.github/dependabot.yml` to check four ecosystems
weekly:

| Ecosystem      | Scope                                    | Notes                                                                |
| -------------- | ---------------------------------------- | -------------------------------------------------------------------- |
| npm            | `/package.json` and `/package-lock.json` | `@mikro-orm/*` and semantic-release packages are grouped separately. |
| Docker         | Dockerfiles under `/docker/**/*`         | Used by local, CI, and production image builds (`node` base images). |
| Docker Compose | Compose files at the repository root     | Service `image:` pins such as MariaDB in dev, CI, and production.    |
| GitHub Actions | workflows under `.github/workflows/`     | Uses the `chore(deps): ` commit-message prefix.                      |

Most npm and GitHub Actions dependency PRs use `chore(deps): ...`. Because
`chore` is mapped to a patch release, merging one to `main` normally creates a
new GitHub release and GHCR image. Docker dependency PRs affect future local,
CI, and release image builds even when application code is unchanged; a
Docker-only PR with a non-releasing commit type will not publish a new GHCR image
until another releasing commit lands.

Review dependency updates as operational changes:

- Keep npm updates paired with the generated `package-lock.json`; do not edit
  the lockfile by hand.
- Run the normal quality gate (`make ci`, `make test`, `make lint`) before
  merge. For docs-only or Docker-unavailable environments, use the closest local
  npm checks such as `npm run build` and let CI verify the Compose path.
- For MikroORM bumps, also run `make db-check` after a build and review
  [`docs/database.md`](database.md) for migration/snapshot expectations.
- For Docker base image or MariaDB image bumps, confirm `make ci` can build the
  CI image and start `dbtest`, then use `make dev` and check both `api` and
  `gateway` logs.
- For GitHub Actions bumps, inspect permission changes and action release notes;
  do not broaden workflow permissions just to satisfy an update.

### Release-tooling updates

`semantic-release` and the `@semantic-release/*` plugins are development
dependencies, but they are part of the production release path. Treat updates to
those packages as release-pipeline changes rather than application-only npm
bumps.

Before merging a release-tooling update:

- Compare the package release notes with `.releaserc.json`. This repository
  explicitly sets the `conventionalcommits` preset, custom release rules, release
  notes sections, Git assets, and the GitHub release asset; upstream default
  preset changes should not affect the pipeline unless this config changes.
- Check parser or `BREAKING CHANGE` note changes carefully. They can alter
  whether commits are considered releasing, major, or only included in release
  notes.
- Confirm `.github/workflows/release.yml` still runs a supported Node.js 26.x
  version. The current semantic-release plugin majors record `node: >=26.13` in
  `package-lock.json`, so local Node 22/24 test results are not representative
  for this workflow.
- Review plugin permission and asset requirements against the workflow's
  `contents`, `issues`, `pull-requests`, and `packages` permissions. Do not
  broaden permissions unless the package changelog or the release config requires
  it.

The QA workflow does not run `npx semantic-release`; the first real execution is
the Release workflow on `main` or a manual `workflow_dispatch`. For pre-merge
confidence, keep the normal build/test/lint gate green and, when Docker is
available, run `npm run bundle` (or `make bundle`) to verify the release
archive input still builds.
After merging, inspect the first Release run's `Release` step, the generated
`chore(release): <version>` commit, and whether the GHCR image steps ran only
when the package version changed.

Node version drift is the most common local pitfall. The app declares
`"node": ">=26.x"`, CI workflows request Node.js 26, and the runtime image uses
`node:26-slim`. `actions/setup-node` resolves the latest matching 26.x release,
but a developer's older local Node can still trigger npm engine warnings from
newer dev tools. Prefer upgrading local Node or using the Docker Makefile
targets instead of bypassing engine checks.

## Container image

`docker/ptitpote/Dockerfile` builds the application from source for production.
The published image is not assembled from the GitHub release tarball; each image
build receives the repository checkout as its Docker context and compiles the app
inside Docker.

The Dockerfile has three stages:

| Stage             | Purpose                                                                 |
| ----------------- | ----------------------------------------------------------------------- |
| `ptitpotebase`    | Starts from `node:26-slim`, installs build tools, and copies manifests. |
| `ptitpotebuilder` | Installs dev dependencies, copies source, and runs `npm run build`.     |
| default           | Copies `dist/`, installs `npm ci --omit=dev`, and runs as `node`.       |

A separate `ptitpotebuilder` target is used by the development Compose file; it
keeps dev dependencies and is meant for local volume-mounted workflows. The CI
Compose overlay builds `ptitpotebase` instead, because it bind-mounts the
repository and runs `npm ci` / `tsc` in the container. The default production
stage keeps only compiled output and production dependencies, then uses
`docker/ptitpote/entrypoint.sh` to start one of three modes.

Production Compose (`make start`) builds the same image for `api` and `gateway`,
passing the mode to the entrypoint:

```yaml
command: ['api'] # api service
command: ['gateway'] # gateway service
```

The published GHCR images use the default production stage. Pick the arch suffix
for the machine that will run the container (`-amd64` or `-arm64`). The entrypoint
accepts one mode:

```bash
docker run --env-file .env ghcr.io/gtspray/ptitpote:<version>-amd64 api
docker run --env-file .env ghcr.io/gtspray/ptitpote:<version>-amd64 gateway
docker run --env-file .env ghcr.io/gtspray/ptitpote:<version>-arm64 both
```

If no mode is provided, the image defaults to `both`, which imports
`src/api.ts` and `src/gateway.ts` in the same Node.js process after compilation.

### Build and deployment paths

Use the path that matches the target environment:

| Path                 | Command or workflow               | Image/runtime behavior                                                                 |
| -------------------- | --------------------------------- | -------------------------------------------------------------------------------------- |
| Local production     | `make start`                      | Builds the default production stage and starts `api` + `gateway` containers.           |
| Local development    | `make dev`                        | Builds `ptitpotebuilder`, bind-mounts source, and runs watch entrypoints.              |
| CI quality gate      | `.github/workflows/qa.yml`        | Runs `make ci`, tests, lint, then builds the production image once with GHA cache.     |
| Release archive      | `npm run bundle` in `release.yml` | Builds TypeScript on the runner and uploads `ptitpote.tar.gz`.                         |
| Published GHCR image | Matrix jobs in `release.yml`      | Native `linux/amd64` and `linux/arm64` production builds, in parallel, with GHA cache. |

Because the production image builds from the repository checkout, Docker layer
caching depends on the source tree and `package*.json` files at build time.
Quality Gate and GHCR publish share a GitHub Actions cache scoped per
architecture (`ptitpote-amd64` / `ptitpote-arm64`). `.dockerignore` keeps docs
media, `site/`, tests, and other non-runtime paths out of the build context. The
Dockerfile does not copy `.env`, but the remaining context is still the
repository root, so keep real credentials out of tracked files and avoid using
remote builders with local secrets in the context.

## Runtime requirements

The image contains the Node.js app only. Provide these external dependencies:

- Discord credentials from `.env.sample`: `APP_ID`, `PUBLIC_KEY`, and
  `BOT_TOKEN`.
- MariaDB connection variables: `DB_HOST`, `MARIADB_DATABASE`,
  `MARIADB_USER`, `MARIADB_PASSWORD`, and `MARIADB_TCP_PORT`.
- A writable `/app/logs` directory or volume; Winston writes rotating log files
  under `logs/`.
- Network access to Discord APIs and to MariaDB.

Application startup applies pending migrations automatically from the API
process before it listens (`api` mode, or `both` via the API import). The
dedicated `gateway` process does not migrate, to avoid concurrent migrators
when Compose runs both services. Manual migration CLI targets remain available;
see [`docs/database.md`](database.md).

## Operational checks

- **Release ran but no image was pushed:** check the `published` output of the
  `release` job. The `publish-image` matrix is skipped when the version is
  unchanged.
- **Release fails after a semantic-release plugin bump:** check the plugin's
  required Node.js version, parser/preset changes, and any new GitHub permission
  or asset requirements before changing workflow permissions.
- **Pulling `latest` or `<version>` fails:** use an arch-specific tag such as
  `ghcr.io/gtspray/ptitpote:<version>-amd64` or
  `ghcr.io/gtspray/ptitpote:<version>-arm64`. The workflow does not publish
  `latest` or an unprefixed version tag.
- **Wrong-arch image on pull:** choose `-amd64` or `-arm64` to match the host;
  the two tags are separate single-platform images.
- **Production image is unexpectedly large or stale:** confirm you are building
  the default Dockerfile stage, not `--target ptitpotebuilder`, and rebuild from
  a clean checkout when local bind mounts or generated files may be influencing
  the context.
- **Container exits immediately:** verify the entrypoint mode is one of `api`,
  `gateway`, or `both`, then check required environment variables.
- **Database tables are missing:** confirm an `api` or `both` process reached
  startup successfully (migrations run during API `initORM`, not from
  `gateway`). Use `make db-up` or the MikroORM CLI if you need to apply
  migrations outside a normal API start.
