# AGENTS.md — TracPrac development home

This folder is the **development home** for TracPrac: source code only.

The **planning home** is `~/Projects/tracparc` — `ANCHOR.md` there is the canonical statement
of what this project is. **Read it before answering any design, scope or requirement question.**
Working master of the build guide: `~/Codespace/backend-db-sync.md` (a dated fallback snapshot
lives at `~/Projects/tracparc/docs/guide/backend-db-sync.md` — never edit the snapshot).

## Ownership rule (this is what keeps the two homes honest)

| Lives here (`~/Codespace/tracparc`) | Lives in the planning home (`~/Projects/tracparc`) |
|---|---|
| `server/` (Go API, migrations) | `ANCHOR.md`, `AGENTS.md`, `docs/` |
| `client/` (SQLite outbox, sync engine) | proposal PDF, analysis & design diagrams |
| `go.mod`, tests, CI config | business case, stack review, architecture spec |
| | build guide, proposal corrections |

- **Code never redefines a decision.** If a design question comes up here, the answer is
  written back to `~/Projects/tracparc/ANCHOR.md` — do not create a second source of truth.
- **No document is duplicated across the two homes.** If you are tempted to copy one, link it.

## Non-negotiables (from the proposal — do not change silently)

- The custody record is an **append-only event log**: immutable rows, identified actor,
  verifiable timestamp. Parcel status is **derived** from the log — never a mutable field.
  No user group may alter a custody record.
- **Offline-tolerant**: clients queue custody events locally (SQLite) and sync on reconnect;
  every event carries a client-generated unique ID so retries never duplicate records.
- **SACCO-agnostic + read-only integration** with SACCO systems. No write-back. Reference data
  arrives by API adapter, CSV import or manual entry per domain; config rows are retired
  (`retired_at`), never deleted.
- **One database for all SACCOs** — shared schema, `sacco_id` on every operational table, tenant
  isolation enforced by PostgreSQL RLS plus a non-owner app role (`tracparc_app`), never by a
  `WHERE` clause alone.
- Out of scope: payment processing, parcel insurance, route optimisation, non-matatu modes.

## Stack

React Native + TypeScript (client; SQLite offline queue) · Go + Gin (API, single binary) ·
PostgreSQL (pgx + raw SQL, no ORM; append-only and state constraints enforced at DB level) ·
golang-migrate · Africa's Talking & Twilio (SMS/USSD/OTP) · Git/GitHub · GoLand (API),
DataGrip (database), Android Studio (Android).

## Conventions

- Product name in written work is **"TracPrac"**. All **identifiers** use the lowercase spelling
  `tracparc`: this folder, the database `tracparc`, roles `tracparc_owner` / `tracparc_app`,
  Go module `tracparc/server`, client DB `tracparc.db`. Never "correct" them to `tracprac`.
- Run `migrate` from **this** folder (the `-path server/migrations` path is relative to it).
- Code comments explain *why*, especially where the proposal's guarantees are enforced.
- Written work follows APA 7th, English.
