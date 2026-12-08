# TracPrac test & build tasks.
#
# Layers (see tests/README.md):
#   test-unit       — pure Go unit tests, no DB/network
#   test-integration— Gin httptest vs a dedicated tracparc_test DB
#   test-system     — black-box HTTP journey against a running server
#   test-e2e        — Maestro device flows (needs an emulator/device)
#   test-all        — unit + integration (the fast, self-contained gate)
#
# CI runs test-unit + test-integration + test-system on every PR. K6 and
# Maestro are separate (scheduled/manual) because they need live infra.

SHELL := /bin/bash
OWNER_URL ?= postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable
APP_URL   ?= postgres://tracparc_app@localhost:5432/tracparc?sslmode=disable
TEST_DB   ?= tracparc_test
TEST_OWNER_URL ?= postgres://tracparc_owner@localhost:5432/$(TEST_DB)?sslmode=disable
TEST_APP_URL ?= postgres://tracparc_app@localhost:5432/$(TEST_DB)?sslmode=disable
MIGRATE   ?= $(HOME)/go/bin/migrate
MIGRATIONS ?= server/migrations
SEED      ?= tests/fixtures/seed.sql
# The shared demo credential (phone + DEMO_PASSWORD). A demo should not
# depend on reading a one-time code out of a server log while presenting.
DEMO_PASSWORD   ?= tracparc2026
DEMO_CREDENTIALS ?= tests/fixtures/demo_password.sql
# The demo stack. The API listens on DEMO_API_PORT against DEMO_DB; the web
# client is served on DEMO_WEB_PORT and points at the API.
DEMO_DB       ?= tracparc_demo
DEMO_API_PORT ?= 8081
DEMO_WEB_PORT ?= 8082
DEMO_LOG_DIR  ?= $(HOME)/tracparc-logs
# Connections INTO the demo database. The owner role creates and migrates
# it; the app role is what the API itself uses.
DEMO_OWNER_URL ?= postgres://tracparc_owner@localhost:5432/$(DEMO_DB)?sslmode=disable
DEMO_APP_URL   ?= postgres://tracparc_app:tracparc_app_dev@localhost:5432/$(DEMO_DB)?sslmode=disable
# The demo fixture: the demo database is built from migrations + this file,
# so a demo can be rebuilt from scratch on any machine (make db-demo-reset).
DEMO_SEED ?= tests/fixtures/demo_seed.sql
# The address the demo is reachable at. It is read at start time on purpose:
# the web bundle bakes the API base URL in, so a hard-coded address goes stale
# the moment the machine joins another network — and the app then reads as
# "the server is down" while the API is perfectly alive.
LAN_IP ?= $(shell ip -4 -o addr show scope global 2>/dev/null | awk 'NR==1{split($$4,a,"/"); print a[1]}')

.PHONY: build test-unit test-integration test-system test-e2e test-all \
        db-test-reset db-test-migrate db-demo-reset db-demo-ensure \
        demo-password demo-up demo-down demo-reset \
        demo-logs demo-log-api demo-log-web \
        start-test-server stop-test-server \
        docker-build docker-up docker-down docker-logs docker-reset docker-buildx

build:
	cd server && go build ./...

test-unit:
	cd server && go test ./...

# Recreate tracparc_test from scratch: drop, migrate, seed. Uses the owner
# role (DDL) via psql/migrate, then applies the deterministic fixture.
db-test-reset:
	@echo "Resetting test database $(TEST_DB)..."
	psql "$(OWNER_URL)" -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$(TEST_DB)' AND pid<>pg_backend_pid();" >/dev/null
	psql "$(OWNER_URL)" -c "DROP DATABASE IF EXISTS $(TEST_DB);" >/dev/null
	psql "$(OWNER_URL)" -c "CREATE DATABASE $(TEST_DB) OWNER tracparc_owner;" >/dev/null
	$(MIGRATE) -path $(MIGRATIONS) -database "$(TEST_OWNER_URL)" up
	psql "$(TEST_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(SEED)
	psql "$(TEST_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_CREDENTIALS)
	@# A Bruno run rotates the refresh token and writes it back into the
	@# environment file, so the env drifts from the fixture. Put the seeded
	@# token back, or the next run starts with a spent credential.
	@for f in bruno/environments/*.bru; do \
		sed -i 's|^  refresh_token: .*|  refresh_token: test-refresh-amina-0001|' "$$f"; \
	done

db-test-migrate:
	$(MIGRATE) -path $(MIGRATIONS) -database "$(TEST_OWNER_URL)" up

# Give the demo accounts the shared password (phone + tracparc2026) on the
# demo database — the one the demo stack actually runs against:
#   make demo-password
# Point it somewhere else with DEMO_OWNER_URL, e.g. the dev database:
#   make demo-password DEMO_OWNER_URL=postgres://tracparc_owner@localhost:5432/tracparc
# Re-running also refreshes the re-verification window, so a demo never
# falls back to the one-time-code flow because the seed is old.
demo-password:
	@echo "Setting the shared demo password ($(DEMO_PASSWORD)) on the demo accounts..."
	psql -w "$(DEMO_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_CREDENTIALS)

# Rebuild the demo database from scratch: drop, create, migrate, seed.
# This is what makes a demo reproducible: the schema comes from the
# migrations and the data from the committed fixture, so the demo database
# no longer depends on whatever happened to be lying around in it.
db-demo-reset:
	@echo "Resetting demo database $(DEMO_DB)..."
	@psql -w "$(OWNER_URL)" -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='$(DEMO_DB)' AND pid<>pg_backend_pid();" >/dev/null
	@psql -w "$(OWNER_URL)" -c "DROP DATABASE IF EXISTS $(DEMO_DB);" >/dev/null
	@psql -w "$(OWNER_URL)" -c "CREATE DATABASE $(DEMO_DB) OWNER tracparc_owner;" >/dev/null
	$(MIGRATE) -path $(MIGRATIONS) -database "$(DEMO_OWNER_URL)" up
	psql -w "$(DEMO_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_SEED)
	psql -w "$(DEMO_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_CREDENTIALS)
	@echo "demo database $(DEMO_DB) is ready"

# Make sure the demo database is usable WITHOUT throwing data away: create
# it if it is missing, migrate it if it is behind, seed it if it is empty,
# and always refresh the demo password. This is what demo-up depends on, so
# "make demo-up" works on a machine that has never run a demo before.
db-demo-ensure:
	@psql -w "$(OWNER_URL)" -c "SELECT 1" >/dev/null 2>&1 || { \
		echo "PostgreSQL is not reachable at $(OWNER_URL)."; \
		echo "Start it first (systemctl start postgresql, or 'docker compose up db'), then run this again."; \
		exit 1; }
	@psql -w "$(OWNER_URL)" -tAc "SELECT 1 FROM pg_database WHERE datname='$(DEMO_DB)'" | grep -q 1 || { \
		echo "Creating demo database $(DEMO_DB)..."; \
		psql -w "$(OWNER_URL)" -c "CREATE DATABASE $(DEMO_DB) OWNER tracparc_owner;" >/dev/null; }
	$(MIGRATE) -path $(MIGRATIONS) -database "$(DEMO_OWNER_URL)" up
	@seeded=$$(psql -w "$(DEMO_OWNER_URL)" -tAc "SELECT count(*) FROM users"); \
	if [ "$$seeded" = "0" ]; then \
		echo "Seeding the demo database ($(DEMO_SEED))..."; \
		psql -w "$(DEMO_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_SEED); \
	fi
	@psql -w "$(DEMO_OWNER_URL)" -v ON_ERROR_STOP=1 -f $(DEMO_CREDENTIALS) >/dev/null

# Start the demo: the API against the demo database, and the web client
# pointed at this machine's CURRENT LAN address.
#
# Both are detached so the target returns and the stack survives the shell
# that started it — a demo server killed with the terminal is a demo server
# that dies mid-presentation.
#
# The demo database is prepared first (db-demo-ensure): created, migrated
# and seeded if it is missing or empty, so this target works on a machine
# that has never run a demo before. Existing demo data is kept.
demo-up: db-demo-ensure
	@mkdir -p $(DEMO_LOG_DIR)
	@echo "Starting the API on :$(DEMO_API_PORT) (database $(DEMO_DB))..."
	cd server && setsid nohup env \
		TRACPARC_DATABASE_URL="$(DEMO_APP_URL)" \
		TRACPARC_HTTP_ADDR=":$(DEMO_API_PORT)" \
		TRACPARC_DEV_AUTH=false \
		TRACPARC_EXPOSE_OTP=true \
		TRACPARC_RATE_LIMIT_DISABLE=true \
		TRACPARC_JWT_SECRET="dev-checkpoint-secret" \
		TRACPARC_REGISTRY_CSV_DIR="../demo/pilot-registry/csv" \
		go run ./cmd/tracparc > $(DEMO_LOG_DIR)/demo-api.log 2>&1 < /dev/null & disown
	@sleep 10
	@echo "Starting the web client on :$(DEMO_WEB_PORT) (API at $(LAN_IP))..."
	cd client && setsid nohup env \
		EXPO_PUBLIC_API_BASE_URL="http://$(LAN_IP):$(DEMO_API_PORT)" \
		bunx expo start --web --port $(DEMO_WEB_PORT) > $(DEMO_LOG_DIR)/demo-web.log 2>&1 < /dev/null & disown
	@sleep 25
	@echo ""
	@echo "API  : http://$(LAN_IP):$(DEMO_API_PORT)  (health: /healthz)"
	@echo "Web  : http://localhost:$(DEMO_WEB_PORT)  (offline outbox needs localhost or HTTPS)"
	@echo "       LAN access needs an HTTPS tunnel; http://$(LAN_IP):$(DEMO_WEB_PORT) cannot save offline"
	@echo "Admin: +254700000006 / $(DEMO_PASSWORD)   (tech_admin)"
	@echo "Logs : $(DEMO_LOG_DIR)/demo-api.log · demo-web.log"

# A demo from a clean slate: rebuild the database, then start the stack.
demo-reset: db-demo-reset demo-up

# Stop the demo by killing whoever holds the ports. Killing the exact
# listener (not a pattern over the process table) matters: a broad match
# also matches the shell running this target.
demo-down:
	@for port in $(DEMO_API_PORT) $(DEMO_WEB_PORT); do \
		pids=$$(ss -ltnp 2>/dev/null | grep ":$$port " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); \
		for pid in $$pids; do echo "stopping pid $$pid on :$$port"; kill $$pid 2>/dev/null || true; done; \
	done
	@sleep 2
	@echo "demo stopped"

# Tail the demo logs. Use Ctrl-C to stop.
#   make demo-logs          # both API + web
#   make demo-log-api       # API only
#   make demo-log-web       # web only
demo-logs:
	@tail -n 50 -f "$(DEMO_LOG_DIR)/demo-api.log" "$(DEMO_LOG_DIR)/demo-web.log"

demo-log-api:
	@tail -n 50 -f "$(DEMO_LOG_DIR)/demo-api.log"

demo-log-web:
	@tail -n 50 -f "$(DEMO_LOG_DIR)/demo-web.log"

test-integration: db-test-reset
	cd server && TRACPARC_TEST_DATABASE_URL="$(TEST_APP_URL)" go test -tags=integration ./cmd/tracparc/... -v

test-system:
	@echo "Running black-box system suite against the running server..."
	bash tests/system/run.sh

test-e2e:
	@echo "Running Maestro E2E flows (requires a device/emulator)..."
	maestro test -e PHONE=$${PHONE:-+254700000001} -e CODE=$${CODE:-000000} client/maestro

test-all: test-unit test-integration

# Container stack (ANCHOR D16).
#
# The compose stack validates the three pieces that CAN be containerised:
# PostgreSQL (with the non-owner app role), the Go API and the Expo web
# client. The mobile runtime is deliberately not here: an APK/IPA is not a
# container, and iOS still needs macOS (ANCHOR §7) — that validation stays on
# EAS and the device farm.
#
# The web image bakes EXPO_PUBLIC_API_BASE_URL into the bundle at build time,
# so reaching the API from another machine means rebuilding with that address,
# not just restarting the container.
COMPOSE ?= docker compose
# Architectures to build for: any host that runs the API or the web client.
PLATFORMS ?= linux/amd64,linux/arm64

docker-build:
	$(COMPOSE) build

# Bring the whole stack up: db -> migrations -> seed -> api -> web. The web
# container waits for the API to report healthy, so the first page load never
# races the API's startup.
docker-up:
	$(COMPOSE) up -d --build
	@echo ""
	@echo "API  : http://localhost:$${API_PORT:-8080}  (health: /healthz)"
	@echo "Web  : http://localhost:$${WEB_PORT:-8082}"
	@echo "DB   : postgres://tracparc_owner@localhost:$${DB_PORT:-5432}/tracparc"
	@echo "Sign in: +254700000001 / tracparc2026   (parcel_ops_manager)"
	@echo ""
	@echo "Rebuild the web bundle for another host with:"
	@echo "  EXPO_PUBLIC_API_BASE_URL=http://<your-lan-ip>:$${API_PORT:-8080} $(COMPOSE) build web && $(COMPOSE) up -d"

docker-down:
	$(COMPOSE) down

docker-logs:
	$(COMPOSE) logs -f api

# Throw the database away and rebuild it from scratch. This is the target
# that proves the migrations and the seed are self-contained: no leftovers
# from a previous run can hide a broken migration.
docker-reset:
	$(COMPOSE) down -v
	$(COMPOSE) up -d --build

# Multi-architecture images without a registry: buildx writes OCI archives
# that can be loaded into any Docker/OCI runtime (or pushed later).
docker-buildx:
	mkdir -p dist
	docker buildx build --platform $(PLATFORMS) -f Dockerfile -o type=oci,dest=dist/tracparc-api.oci .
	docker buildx build --platform $(PLATFORMS) -f client/Dockerfile -o type=oci,dest=dist/tracparc-web.oci ./client
	@echo "OCI archives in dist/ (load with: docker load -i dist/tracparc-api.oci)"
