none: help
cG=\033[0;32m
tR=\033[0m
tB=\033[1m
	
# OS detection
UNAME_S := $(shell uname -s)
JQC :=  jq --indent 0 -R '. as $$line | try (fromjson) catch $$line'
ifeq ($(UNAME_S),Darwin)
	OS := macos
	DC_CMD := docker-compose -f docker-compose.yml -f docker-compose.local.yml
else ifeq ($(OS),Windows_NT)
    OS := windows
	DC_CMD := docker-compose -f docker-compose.yml -f docker-compose.local.yml
else
	OS := linux
	DC_CMD := docker compose -f docker-compose.yml -f docker-compose.local.yml
endif

DC_CMD_DEV := $(DC_CMD) -f docker-compose.dev.yml
DC_CMD_CI := $(DC_CMD_DEV) -f docker-compose.ci.yml
DOC_STUDIO_CAPTURE_IMAGE := ghcr.io/gtspray/fake-discord-front/doc-studio-capture:latest

os:
	@echo "🫖 $(tB)P'titpote $(OS)$(tR)"
	@touch docker-compose.local.yml

## Help instructions
help: os
	@echo "\n $(tB)​Usage:$(tR)"
	@echo "\n  make $(cG)target$(tR)"
	@echo "\n $(tB)Available targets:$(tR)"
	@awk '/^[a-zA-Z\-\\_0-9\.@]+:/ { \
		returnMessage = match(n4line, /^# (.*)/); \
		if (returnMessage) { \
			titleMessage = substr(n4line, 2, RLENGTH);\
			printf "\n  $(tB)%s$(tR)", titleMessage; \
		} \
		helpMessage = match(lastLine, /^## (.*)/); \
		if (helpMessage) { \
			helpCommand = substr($$1, 0, index($$1, ":")-1); \
			helpMessage = substr(lastLine, RSTART + 3, RLENGTH); \
			printf "\n     $(cG)%-12s$(tR)%s", helpCommand, helpMessage; \
		} \
	} \
	{ n5line = n4line; n4line = n3line; n3line = n2line; n2line = lastLine; lastLine = $$0;}' $(MAKEFILE_LIST)
	@echo ""

###
# Production
###

## Run containers
start: os
	docker run --rm -v "$(CURDIR)/logs:/logs" alpine:3.21 chown -R 1000:1000 /logs
	$(DC_CMD) up -d --build --force-recreate --no-deps --remove-orphans

## Halt containers
stop: os
	$(DC_CMD_DEV) down --remove-orphans

## Follow bot container logs
logs: os
	$(DC_CMD) logs -f  --no-log-prefix -n 200 api gateway | $(JQC)

## Install slash commands on discord
register: os
	$(DC_CMD) exec api npm run --silent register | $(JQC)

## Restart containers
restart: os
	$(DC_CMD) down
	@sleep 1
	$(DC_CMD) up -d --remove-orphans

## Migrate database up to the latest version
db-up: os
	$(DC_CMD) run --entrypoint "" api npx mikro-orm migration:up | $(JQC)

## Migrate database one step down
db-down: os
	$(DC_CMD) run --entrypoint "" api npx mikro-orm migration:down | $(JQC)

## Check if database schema is up to date
db-check: os
	$(DC_CMD) run --entrypoint "" api npx mikro-orm migration:check | $(JQC)

## Create a database dump
db-dump: os
	$(DC_CMD) exec -t database sh /database/bin/db-dump

## Run shell inside database container
db-sh: os
	$(DC_CMD) exec -t database sh /database/bin/db-sh

###
# Developper
###

## Intall dev dependecies
install: os
	$(DC_CMD_DEV) run --entrypoint "" api npm ci

## Run containers as developpement mode
dev: os
	$(DC_CMD_DEV) run --build --entrypoint "" api npm run build
	$(DC_CMD_DEV) up -d --build --remove-orphans

## Build with watch mode (need containers as developpement mode)
## TypeScript 7's native watcher (fanotify) does not see host edits on Docker
## bind mounts; drive rebuilds with nodemon polling instead of `tsc -w`.
tsc: os
	$(DC_CMD_DEV) run --entrypoint "" api \
		npx nodemon -L -q --watch src --watch tsconfig.json --watch global.d.ts \
		--ext ts,json --exec "npm run build"

## Run tests with watch mode (need containers as developpement mode)
testw: os
	$(DC_CMD_DEV) run --entrypoint "" api npx vitest dev

## Format all files with Prettier (need containers as developpement mode)
pretty: os
	$(DC_CMD_CI) run --no-deps --entrypoint "" api npx prettier . --write

## Run shell inside bot container
sh: os
	$(DC_CMD) exec api bash

## Regenerate usage documentation scenario GIFs and WebMs
docs: os
	docker pull $(DOC_STUDIO_CAPTURE_IMAGE)
	@for dir in $$(find docs/usage -mindepth 1 -maxdepth 1 -type d | sort); do \
		if ls "$$dir"/*.json >/dev/null 2>&1; then \
			echo "→ $$dir"; \
			docker run --rm -v "$(CURDIR):/work" $(DOC_STUDIO_CAPTURE_IMAGE) \
				capture-dir "$$dir/" --format gif,webm; \
		fi; \
	done

## Build user documentation site (VitePress)
docs-site: os
	cd site && npm ci && npm run build

###
# ci
###

## Run containers as ci mode
ci: os
	$(DC_CMD_CI) up -d dbtest --remove-orphans
	$(DC_CMD_CI) run --no-deps --entrypoint "" api sh -c "npm ci && npm run build"
	$(DC_CMD_CI) up dbtest --wait

## Lint formatting (Prettier) and TypeScript (tests)
lint: os
	$(DC_CMD_CI) run --no-deps --entrypoint "" api npm run lint

## Run tests (need containers as developpement mode)
test: os
	$(DC_CMD_CI) run --entrypoint "" api npm --silent test

## Create the archive of built sources
bundle: os
	$(DC_CMD_CI) run --entrypoint "" api npm ci
	$(DC_CMD_CI) run --entrypoint "" api npm run bundle
	