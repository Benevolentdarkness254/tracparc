# Bruno API collection

Executable HTTP tests for every TracPrac endpoint (35 endpoints) plus negative,
replay and role-violation cases. Requests live in feature folders; each has a
`tests` block asserting status and response shape.

## Layout

| Folder | Endpoints covered |
|---|---|
| `00-health.bru` (root) | `GET /healthz` |
| `01-auth/` | OTP request, verify, password login (D10), refresh, refresh-replay (negative), set password, my credentials — the folder signs in first, so a run needs no pre-existing token |
| `08-track/` | public track, public tracking, unknown-code 404 |
| `02-admin/` | onboard a SACCO (D21) — platform scope only; creates a tenant, so it is destructive to the fixture — switch workspace (D22), which moves the session into another SACCO; and people administration (D24): the roster, retire → reinstate, block → unblock sign-in. The people requests act on `personUserId` (Grace, a seeded customer) and put the fixture back themselves, but a run still ends with `make db-test-reset` |
| `02-parcels/` | register, get, my list, my detail, rates |
| `03-custody/` | batch events, replay duplicate, positions, authenticated tracking |
| `05-notifications/` | inbox, invalid-limit 400 |
| `06-loss/` | loss report (full custody evidence) |
| `04-complaints/` | raise, my list, my detail, queue, assign→respond→close, illegal transition |
| `07-loyalty/` | my loyalty |
| `09-crm/` | customer, tiers get/put, non-ops 403 |
| `10-analytics/` | analytics (ops + observer) |
| `11-registry/` | routes/vehicles/depots/staff, config state/conflicts/domain, import dry-run, import reports |
| `12-negative/` | no-auth 401, wrong-role 403, parcel-not-found 404 |

> **Execution order:** folders are numbered (`01-auth` … `12-negative`) so a
> fresh `bru run` registers a parcel in `02-parcels` before `03-custody`,
> `04-complaints`, `06-loss` and `08-track` consume `parcel_id`/`parcel_code`.
> Do not remove the numeric prefixes.

## Prerequisites

1. **Bruno CLI** (tests use `bru` test scripts): `npm install -g @usebruno/cli`
2. A running API on `:8080` and, for registry import tests, the pilot registry
   on `:8090` plus a configured `TRACPARC_REGISTRY_CSV_DIR`.
3. The test database seeded from `tests/fixtures/seed.sql` (see `tests/README.md`).

## Auth modes — two environments

Every authenticated request sends **both** header sets. Whichever server is
targeted ignores the other:

- **`Dev-Headers`** env — target a `TRACPARC_DEV_AUTH=true` server. Identity
  comes from `X-User-Id` / `X-Sacco-Id` / `X-Role`; `Authorization` is ignored.
- **`JWT`** env — target a `DEV_AUTH=false` server. Identity comes from the
  `Authorization: Bearer` token; the `X-*` headers are ignored.

Switching environments therefore switches both the auth mode and the identity
source. To obtain a real access token in JWT mode:
- either paste a pre-minted token into `access_token`, or
- run `auth/03-refresh` with `refresh_token = test-refresh-amina-0001` (a known
  token seeded by `tests/fixtures/seed.sql`); the test rotates and stores the
  new pair automatically.

**D10 everyday sign-in:** since the auth redesign, `auth/05-login` (phone +
password) is the normal way in. In a fresh test DB no account has a password
yet, so `05-login` answers 401 `password_not_set` until you complete one OTP
sign-in (`01-request-otp` → `02-verify-otp`) and set a password via
`06-set-password`. Set `password` in the environment first (it is not
committed). After that, `05-login` mints and stores a fresh pair.

> In production (`DEV_AUTH=false`) the OTP plaintext is **never** logged, so
> `auth/01-request-otp` → `02-verify-otp` cannot self-provision a token from the
> logs. That is why the fixture seeds known refresh tokens. Against a dev
> server, the OTP code *is* logged — copy it into `otp_code` for the OTP flow.

## Running

For a manual proof run in **Bruno Desktop**, use `bruno/environments/Proof.bru`:
`baseUrl` points at `http://localhost:8084` (a dedicated test instance, NOT the
dev DB). Reset the fixture first with `make db-test-reset` — it recreates the
database, re-applies the seeded credentials and puts the seeded refresh token
back into the environment files — then run the collection against the proof
server. `01-auth/05-login` (phone + password) signs in first and stores the
pair, so `03-refresh` rotates a token minted in the same run; nothing has to
exist in the env file beforehand.

> **Proof runs are destructive to the test fixture:** `01-auth/03-refresh`
> rotates the seeded refresh token, consuming it. Always `make db-test-reset`
> (and re-apply the seeded credentials) before each full collection run — the
> same rule CI follows. If a run leaves the fixture dirty, reset it.

```sh
# whole collection against the dev-header server
bru run --env Dev-Headers

# a single folder
bru run 01-auth --env Dev-Headers

# JWT mode (after minting a token)
bru run 02-parcels --env JWT
```

Some requests chain state through environment variables: `01-auth/03-refresh`
mints and stores `access_token`/`refresh_token` from the seeded refresh token,
`02-parcels/01-register` stores `parcel_id` + `parcel_code`, and
`04-complaints/01-raise` stores `complaint_id`. Folders are numerically prefixed
so producers run before consumers in a single `bru run`.

**Repeatability:** `bru run` writes chained values back into the env file and
refresh-token rotation is single-use. Before each fresh full-collection run,
reset with `make db-test-reset` — it recreates the DB, re-applies the seeded
credentials and rewrites `refresh_token` in every `bruno/environments/*.bru`
back to the seeded `test-refresh-amina-0001`, so the run starts from the
fixture rather than from whatever the last run left behind. In CI this is
automatic — the job seeds a fresh DB and checks out a clean env.

## Rate limiting

The API limits OTP/verify/refresh/track per IP **and** per route (5/10/30/60 per
minute). For local/CI runs start the server with `TRACPARC_RATE_LIMIT_DISABLE=true`
so the suite is not 429'd. The dedicated K6 `rate-limit.js` scenario starts the
server **with** the limiter enabled to verify 429s and per-route bucket
independence.

@1060@