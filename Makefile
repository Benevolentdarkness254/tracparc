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

.PHONY: build test-unit test-integration test-system test-e2e test-all \
        db-test-reset db-test-migrate start-test-server stop-test-server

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

db-test-migrate:
	$(MIGRATE) -path $(MIGRATIONS) -database "$(TEST_OWNER_URL)" up

test-integration: db-test-reset
	cd server && TRACPARC_TEST_DATABASE_URL="$(TEST_APP_URL)" go test -tags=integration ./cmd/tracparc/... -v

test-system:
	@echo "Running black-box system suite against the running server..."
	bash tests/system/run.sh

test-e2e:
	@echo "Running Maestro E2E flows (requires a device/emulator)..."
	maestro test -e PHONE=$${PHONE:-+254700000001} -e CODE=$${CODE:-000000} client/maestro

test-all: test-unit test-integration
