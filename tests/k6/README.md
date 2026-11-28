# K6 load & performance tests

K6 scenarios for latency, rate limiting and user simulation. K6 is installed
locally (`k6 v2.4.0` via `~/.local/bin/k6`) and in CI via the `grafana/k6`
Docker image — it is never installed into application images.

## Before running

Start the API. For `latency.js` and `user-simulation.js`, disable the in-memory
rate limiter so synthetic load isn't 429'd:

```sh
cd server
TRACPARC_DATABASE_URL=postgres://tracparc_app@localhost:5432/tracparc?sslmode=disable \
TRACPARC_NOTIFY_DATABASE_URL=postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable \
TRACPARC_JWT_SECRET=dev-checkpoint-secret \
TRACPARC_DEV_AUTH=true \
TRACPARC_RATE_LIMIT_DISABLE=true \
TRACPARC_REGISTRY_API_URL=http://127.0.0.1:8090 \
TRACPARC_REGISTRY_CSV_DIR=../demo/pilot-registry/csv \
go run ./cmd/tracparc
```

`rate-limit.js` is the exception: start the server **without**
`TRACPARC_RATE_LIMIT_DISABLE` so the limiter is active.

The database must be seeded (`tests/fixtures/seed.sql`) — the scripts reference
parcel code `TP-8HLN8X3C` and users 1–4.

## Scenarios

| Script | What it proves |
|---|---|
| `latency.js` | Ramping VUs (0→20→50→0) over read endpoints; `http_req_duration` p95<500ms, p99<1000ms, <1% failures. |
| `rate-limit.js` | OTP budget from one IP yields 202 then 429; a different route from the same IP is **not** blocked — regression for the shared-window bug. Run with limiter enabled. |
| `user-simulation.js` | Constant arrival rate (10/s): health → track → register context → custody events with unique `event_uuid` per VU/iteration → done. |

All scenarios pin a distinct `X-Forwarded-For` per VU (config.js) so VUs occupy
separate IP buckets when the limiter is on; `rate-limit.js` deliberately pins
all traffic to one IP.

## Running

```sh
k6 run tests/k6/latency.js
k6 run tests/k6/rate-limit.js
k6 run tests/k6/user-simulation.js

# override target / thresholds via env
K6_BASE_URL=http://localhost:8080 k6 run tests/k6/latency.js
```

## Config (config.js)

- `K6_BASE_URL` (default `http://localhost:8080`)
- `K6_USER_ID`, `K6_SACCO_ID`, `K6_ROLE` — dev-header identity
- `K6_PARCEL_CODE` — parcel to exercise
- `K6_CREW_ID` — crew user for event posting

Note: dev-header auth requires a `TRACPARC_DEV_AUTH=true` server. Against a
production-auth server, replace `devHeaders` with a minted Bearer token via
`authHeaders`.
