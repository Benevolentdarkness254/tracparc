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

## API testing

Bruno is the API testing tool — the collection lives at `bruno/` in this repo (open the folder
as a collection in the Bruno app, pick the `Dev` environment). Requests capture the JWT session
automatically after `Verify OTP`; the one manual step is pasting the OTP code from the server
log into the `otp_code` variable — the API deliberately never returns the code in a response.
