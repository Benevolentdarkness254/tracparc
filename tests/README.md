# TracPrac test suite

A layered test framework: unit → integration → system → E2E, plus K6 load
tests and a Bruno API collection. Everything runs against disposable state;
no test writes to the production `tracparc` database.

## Layers

| Layer | What it tests | Command | Needs running server? |
|---|---|---|---|
| Unit | Pure Go logic (state machine, validators, auth, loyalty tiers) | `make test-unit` | No |
| Integration | Real Gin router (`NewRouter`) over `httptest` vs `tracparc_test` (RLS) | `make test-integration` | No (DB only) |
| System | Black-box HTTP journey + role gates vs a running server | `make test-system` | Yes |
| E2E | On-device flows (login, public track, offline capture) | `make test-e2e` | Yes + device/emulator |
| Load | Latency, rate-limit, user-simulation | See `tests/k6/README.md` | Yes |
| Manual (Expo Go) | On-device client smoke test over LAN **or USB** (`adb reverse`) | See `tests/PHONE_TESTING.md` | Yes + phone |

Run everything with `make test-all`.

## Prerequisites

- Go 1.26 (matches `go.mod` and the Dockerfile).
- `psql`, `~/go/bin/migrate`, and the `tracparc_owner` / `tracparc_app` roles
  reachable via `~/.pgpass` (passwordless).
- `jq` (system suite), `curl`.
- A local k6 binary (`~/.local/bin/k6`) for load tests — `k6 version`.
- Bruno CLI (`npm i -g @usebruno/cli`) for the API collection — see `bruno/README.md`.

## Integration database (`tracparc_test`)

`make db-test-reset` drops and recreates `tracparc_test`, applies all migrations
from `server/migrations`, and loads `tests/fixtures/seed.sql`. The fixture seeds
SACCO 1, four staff users, a route, a vehicle, a rate card, and **known refresh
tokens** so the JWT auth path can be exercised without reading OTP codes from
logs. The integration suite sets `TRACPARC_DEV_AUTH=true` and
`TRACPARC_RATE_LIMIT_DISABLE=true`; it builds the real router in-process.

## Test controls (why they exist)

- `TRACPARC_RATE_LIMIT_DISABLE=true` — the in-memory limiter keys on
  `ClientIP|FullPath` and would 429 a fast suite. Tests/CI disable it; the
  dedicated `tests/k6/rate-limit.js` scenario runs with it **enabled** in
  isolation to verify the per-route bucket behaviour.
- `TRACPARC_DEV_AUTH=true` — dev header identity (`X-User-Id`/`X-Sacco-Id`/
  `X-Role`) so tests don't depend on a live OTP/SMS gateway. The Bruno JWT env
  exercises the Bearer path against the seeded refresh tokens.
- Production never logs OTP plaintext; automated tests use seeded refresh
  tokens instead. A dev-only `TRACPARC_EXPOSE_OTP=true` flag exists **solely**
  for manual phone/Expo-Go testing against a `DEV_AUTH=false` server (no SMS
  gateway yet) — see `tests/PHONE_TESTING.md`. It is never enabled in CI or a
  real deployment.

## Running against a live server

Start the backend (dev auth + rate limit disabled + pilot registry) and, for the
registry/fixture scenarios, the pilot registry API:

```bash
cd server
TRACPARC_DATABASE_URL='postgres://tracparc_app@localhost:5432/tracparc?sslmode=disable' \
TRACPARC_NOTIFY_DATABASE_URL='postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable' \
TRACPARC_HTTP_ADDR=:8080 TRACPARC_JWT_SECRET=dev-checkpoint-secret \
TRACPARC_DEV_AUTH=true TRACPARC_RATE_LIMIT_DISABLE=true \
TRACPARC_REGISTRY_API_URL=http://127.0.0.1:8090 \
TRACPARC_REGISTRY_CSV_DIR="$PWD/../demo/pilot-registry/csv" \
go run ./cmd/tracparc
```

Then `BASE_URL=http://localhost:8080 make test-system`.

## CI

`.github/workflows/pr.yml` runs unit + integration + system on every PR (Go
1.26, disposable DB, rate limit disabled) and gates merges. `.github/workflows/k6.yml`
runs the load scenarios on a schedule / manual dispatch via the `grafana/k6`
Docker image — load tests never gate a PR.
