# TracPrac — development home

Source code for **TracPrac**, a cross-platform parcel delivery management and custody tracking
application for Kenya's matatu SACCOs and their service users.

This folder holds **code**. Planning, specifications and the academic documents live in
**`~/Projects/tracparc`** — start there:

- `~/Projects/tracparc/ANCHOR.md` — what the project is (read this first)
- `~/Codespace/backend-db-sync.md` — **the build guide you type from** (working master, right
  next to the code)
- `~/Projects/tracparc/docs/technical/` — architecture, tenancy model, SACCO data sourcing

## Layout

```
tracparc/                 <- you are here (development home)
├── server/               # Go + Gin API, one binary
│   ├── cmd/tracparc/     # main.go — wiring, routes, shutdown
│   ├── internal/         # config, db, auth, custody, notify, track
│   └── migrations/       # golang-migrate: 000001–000005 (.up.sql / .down.sql)
└── client/               # React Native data layer
    ├── outbox.ts         # SQLite outbox + capture() + sync engine (drain, backoff, park)
    └── gps_outbox.ts     # GPS twin: offline position fixes, retry-safe by device time
```

The React Native **screens** are built with AI tools; the data layer and everything under
`server/` are typed by hand. See guide Part 4 for the boundary those tools may not cross.

## First commands

```fish
cd ~/Codespace/tracparc
migrate -version                      # should print: dev
go build ./...                        # should be silent
```

Database: `tracparc` on `localhost:5432` (PostgreSQL 18). Migrations run as `tracparc_owner`;
the API connects as `tracparc_app`.

## Demo sign-in

The seeded demo accounts share **one** password, so a demo never depends on reading a
one-time code out of a server log while presenting:

| Phone | Name | Role |
|---|---|---|
| `+254700000001` | Amina Otieno | parcel_ops_manager |
| `+254700000002` | Joseph Kimani | vehicle_crew |
| `+254700000004` | Grace Wanjiru | sender |
| `+254700000005` | Faith Achieng | depot_handler |
| `+254700000006` | Moses Njoroge | tech_admin |

Password: `tracparc2026` (a demo credential — never load it into a real database).
Apply it to whichever database you run the API against:

```fish
make demo-password                                  # the dev database
make demo-password OWNER_URL='postgres://tracparc_owner@localhost:5432/tracparc_demo?sslmode=disable'
```

`make db-test-reset` applies it to `tracparc_test` as part of the seed. The one-time
code remains for first sign-in, password reset and the 30-day re-verification
("Sign in with a code instead" on the login screen).

## API testing

Bruno is the API testing tool — the collection lives at `bruno/` in this repo (open the folder
as a collection in the Bruno app, pick the `Dev` environment). Requests capture the JWT session
automatically after `Verify OTP`; the one manual step is pasting the OTP code from the server
log into the `otp_code` variable — the API deliberately never returns the code in a response.

## Container stack (Docker)

The API, the database and the web client are containerised so the whole system can be
validated on any machine with Docker — no local PostgreSQL, no local Go toolchain, no local
Node install (ANCHOR D16).

```fish
make docker-up          # build images, start db -> migrate -> seed -> api -> web
make docker-logs        # tail the API
make docker-down        # stop (keep the database volume)
make docker-reset       # stop AND delete the volume, then rebuild from scratch
```

`make docker-reset` is the honest test of the stack: it throws the database away and
rebuilds it from the migrations plus the seed, so nothing from an earlier run can hide a
broken migration.

| Service | URL / port | What it is |
|---|---|---|
| Web client | http://localhost:8082 | Expo web export served by nginx |
| API | http://localhost:8080 (`/healthz`) | Go binary in a distroless image |
| PostgreSQL | `localhost:5432/tracparc` | owner `tracparc_owner`, app role `tracparc_app` |
| Pilot registry | internal only | the read-only reference-data API (`demo/pilot-registry`) |

Sign in with any of the [demo accounts](#demo-sign-in) above — password `tracparc2026`.
The API runs with **real JWT authentication** (no dev-auth header bypass) against the
seeded data, so the container stack exercises the same login path as production.

**Reaching the stack from another machine.** The web bundle bakes the API address in at
build time, so a phone or a second computer needs the image rebuilt with the right address:

```fish
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:8080 docker compose build web
docker compose up -d
```

**Other architectures.** `make docker-buildx` builds the API and web images for
`linux/amd64,linux/arm64` and writes OCI archives to `dist/`.

**What Docker does *not* cover.** The mobile runtime is not containerised: an APK/IPA is
not a container, the Android build still runs through EAS or a local Gradle build, and iOS
still needs macOS (ANCHOR §7). Docker validates the server, the database and the web client;
device flows stay on emulators and the Maestro suite (`make test-e2e`).

