<div align="center">

# TracPrac

**Verifiable parcel custody for Kenya's matatu SACCOs.**

Every hand-off from dispatch to delivery is recorded as an immutable event, so a parcel dispute is settled by evidence, not memory.

[![Go](https://img.shields.io/badge/Go-1.26-00ADD8?logo=go&logoColor=white)](https://go.dev)
[![React Native](https://img.shields.io/badge/React_Native-Expo-000020?logo=expo&logoColor=white)](https://expo.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows)

[Features](#-features) · [Architecture](#-architecture) · [Quick start](#-quick-start-docker) · [Development setup](#-development-setup) · [Testing](#-testing) · [FAQ](#-faq) · [Project layout](#-project-layout)

</div>

---

## Why TracPrac

Parcel courier over Kenya's matatu network is everyday and affordable, but it runs on phone calls, handwritten notes and trust. When a parcel is offloaded at the wrong depot, released to the wrong person, or lost, there is **no record** to tell those failures apart, so every dispute becomes one person's word against another's.

TracPrac gives SACCOs a custody record that can be trusted:

- **Every transfer is an event.** Dispatch, transit, arrival and release are immutable rows with an identified actor and a server-side timestamp.
- **Status is derived, never edited.** A parcel's state is computed from its history, so the record cannot be rewritten without leaving a trace.
- **Built for the real network.** Events recorded offline are queued on the device and applied on reconnect, with no loss and no duplicates.

## ✨ Features

| | Feature | What it does |
|---|---|---|
| 🔐 | **Secure sign-in** | Phone + password for everyday use, with a one-time SMS code for first sign-in, password reset and periodic re-verification. Role-based access throughout. |
| 📦 | **Parcel registration** | Register consignments with a unique identifier, destination and size, and confirm payment at the counter. |
| ⛓️ | **Append-only custody log** | Each custody transfer is an immutable, reason-bearing event. No user group can alter a record. |
| 🚚 | **Crew & vehicle manifests** | Depot staff assign crew to vehicles; crews record transit and arrival and read their vehicle's live manifest. |
| 🔔 | **Notifications** | Status updates over the app, SMS (Africa's Talking / Twilio) and USSD for users without smartphones. |
| 📍 | **Live tracking** | A public tracking view for senders and recipients, plus GPS position tracking for vehicles. |
| 🧾 | **Loss reporting** | Compile the complete custody history of a missing parcel, with actor identity, as evidence. |
| 🎫 | **Complaint ticketing** | Customers raise tickets on their own parcels; operations assign, respond and close them. |
| 🎁 | **Loyalty & CRM** | Sender loyalty tiers and discounts, accrued from delivered parcels in an append-only ledger. |
| 📊 | **Analytics** | Volume, route utilisation, repeat-customer and complaint views for SACCO executives. |
| 🏢 | **Multi-SACCO by design** | One database and one schema, isolated per SACCO by PostgreSQL row-level security, not by application filters. |
| 🎨 | **Per-SACCO branding** | Each SACCO's colours and logo applied at runtime, with a built-in theme as the offline fallback. |
| 🔌 | **Read-only integration** | Reference data (vehicles, crew, routes, depots) arrives by API, CSV/XLSX import or manual entry. Nothing is written back to SACCO systems. |

## 🏗️ Architecture

```
┌──────────────────────────┐        ┌──────────────────────────┐
│  Mobile & web client     │        │   Pilot registry (read)  │
│  React Native · Expo     │        │   SACCO reference data   │
│  SQLite offline outbox   │        └────────────┬─────────────┘
└────────────┬─────────────┘                     │ read-only
             │ REST / JSON (JWT)                 │
             ▼                                   ▼
┌──────────────────────────────────────────────────────────────┐
│  API — Go + Gin, single binary                                │
│  auth · custody ingest · tracking · notifications · registry │
└────────────┬───────────────────────────────┬─────────────────┘
             │ tenant-scoped SQL (pgx)       │ SMS / USSD / OTP
             ▼                               ▼
┌──────────────────────────────┐   ┌──────────────────────────┐
│  PostgreSQL 18               │   │  Africa's Talking/Twilio │
│  RLS + non-owner app role    │   └──────────────────────────┘
│  append-only custody log     │
└──────────────────────────────┘
```

**Design principles that the code enforces, not just documents:**

1. **Append-only custody** — the database rejects updates and deletes on custody rows. Parcel status is derived from the log.
2. **Idempotent by design** — every client-generated event carries a unique ID, so retries over a flaky network never create duplicate records.
3. **Tenant isolation in the database** — PostgreSQL row-level security plus a non-owner `tracparc_app` role. A missing `WHERE` clause cannot leak another SACCO's data.
4. **Server time, never device time** — event ordering is anchored on the server clock.
5. **Retire, never delete** — reference-data rows are retired, so historical custody events always resolve to the right vehicle and actor.

### Tech stack

| Layer | Technology |
|---|---|
| Client | React Native, Expo, TypeScript, Expo Router |
| Offline storage | SQLite (`expo-sqlite`) outbox with a sync engine |
| API | Go 1.26, Gin, single static binary |
| Database | PostgreSQL 18, pgx with raw SQL (no ORM) |
| Migrations | golang-migrate |
| Messaging | Africa's Talking & Twilio (SMS, USSD, OTP) |
| Containers | Docker, Docker Compose, distroless API image, nginx for the web client |
| CI | GitHub Actions |

## 🚀 Quick start (Docker)

The fastest way to see the whole system running. You need **only Docker**, no local Go, Node or PostgreSQL.

```bash
git clone https://github.com/Benevolentdarkness254/tracparc.git
cd tracparc
make docker-up
```

When the stack is healthy:

| Service | URL | Notes |
|---|---|---|
| Web client | http://localhost:8082 | Expo web build served by nginx |
| API | http://localhost:8080/healthz | Go binary, distroless image |
| PostgreSQL | `localhost:5432/tracparc` | Owner `tracparc_owner`, app role `tracparc_app` |

Sign in with any demo account (password `tracparc2026`):

| Phone | Name | Role |
|---|---|---|
| `+254700000001` | Amina Otieno | Parcel operations manager |
| `+254700000002` | Joseph Kimani | Vehicle crew |
| `+254700000004` | Grace Wanjiru | Sender |
| `+254700000005` | Faith Achieng | Depot handler |
| `+254700000006` | Moses Njoroge | Technical administrator |

> The demo password is a **demo credential**. Never load it into a real database.

Useful commands:

```bash
make docker-logs     # tail the API
make docker-down     # stop, keep the database volume
make docker-reset    # stop, delete the volume and rebuild from scratch
```

`make docker-reset` is the honest test of the stack: it discards the database and rebuilds it from the migrations and seed, so a broken migration cannot hide behind old data.

## 💻 Development setup

Pick your operating system. Each section gets you to a running API and a working test suite.

### Prerequisites (all platforms)

| Tool | Version | Used for |
|---|---|---|
| Git | any recent | Cloning and version control |
| Go | 1.26 | The API (`server/`) |
| PostgreSQL | 18 | The database |
| golang-migrate | v4 | Schema migrations (`migrate`) |
| Node.js + npm | Node 22 | The client (`client/`) |
| Docker (optional) | 24+ | The full container stack |
| `make`, `psql`, `jq`, `curl` | any | Build, test and system-suite tasks |

Clone the repo once, then follow your platform:

```bash
git clone https://github.com/Benevolentdarkness254/tracparc.git
cd tracparc
cp .env.example .env     # fill in real values; .env is git-ignored
```

---

### 🐧 Linux (Ubuntu / Debian)

```bash
# Toolchain and database
sudo apt update
sudo apt install -y git make postgresql postgresql-client jq curl
sudo systemctl enable --now postgresql

# Go 1.26 — official tarball (apt often ships an older Go)
curl -LO https://go.dev/dl/go1.26.0.linux-amd64.tar.gz
sudo rm -rf /usr/local/go && sudo tar -C /usr/local -xzf go1.26.0.linux-amd64.tar.gz
echo 'export PATH=$PATH:/usr/local/go/bin:$HOME/go/bin' >> ~/.bashrc && source ~/.bashrc

# golang-migrate
go install -tags 'postgres' github.com/golang-migrate/migrate/v4/cmd/migrate@latest

# Node 22 for the client (matches client/Dockerfile)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

**Create the database roles** (owner runs migrations, app role serves requests):

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE tracparc_owner LOGIN;
CREATE ROLE tracparc_app   LOGIN PASSWORD 'tracparc_app_dev';
CREATE DATABASE tracparc OWNER tracparc_owner;
SQL
```

Then run the migrations and the API:

```bash
migrate -path server/migrations -database 'postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable' up
cd server && TRACPARC_DATABASE_URL='postgres://tracparc_app:tracparc_app_dev@localhost:5432/tracparc?sslmode=disable' TRACPARC_DEV_AUTH=true TRACPARC_JWT_SECRET=dev-secret go run ./cmd/tracparc
```

> **Docker alternative:** `sudo apt install docker.io docker-compose-v2`, add yourself to the `docker` group (`sudo usermod -aG docker $USER`, then log out and back in), and use [Quick start](#-quick-start-docker).

---

### 🍎 macOS (Apple Silicon & Intel)

```bash
# Toolchain via Homebrew
brew install git make go postgresql@18 jq golang-migrate node
brew services start postgresql@18

# Make psql and migrate available
echo 'export PATH="/opt/homebrew/opt/postgresql@18/bin:$HOME/go/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

**Create the database roles:**

```bash
psql postgres <<'SQL'
CREATE ROLE tracparc_owner LOGIN;
CREATE ROLE tracparc_app   LOGIN PASSWORD 'tracparc_app_dev';
CREATE DATABASE tracparc OWNER tracparc_owner;
SQL
```

Run the migrations and the API (same commands as Linux):

```bash
migrate -path server/migrations -database 'postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable' up
cd server && TRACPARC_DATABASE_URL='postgres://tracparc_app:tracparc_app_dev@localhost:5432/tracparc?sslmode=disable' TRACPARC_DEV_AUTH=true TRACPARC_JWT_SECRET=dev-secret go run ./cmd/tracparc
```

> **Docker alternative:** install [Docker Desktop for Mac](https://www.docker.com/products/docker-desktop/) and use [Quick start](#-quick-start-docker). Docker images build for both `arm64` and `amd64`.

---

### 🪟 Windows (10 / 11)

Use **PowerShell** as Administrator for the installs, or run everything inside **WSL 2** (recommended — every command in the Linux section then works unchanged).

**Option A — WSL 2 (recommended)**

```powershell
wsl --install -d Ubuntu
```

Open the Ubuntu shell and follow the [Linux](#-linux-ubuntu--debian) section exactly.

**Option B — native Windows**

```powershell
# Package managers
winget install --id Git.Git -e
winget install --id GoLang.Go -e
winget install --id PostgreSQL.PostgreSQL.18 -e
winget install --id OpenJS.NodeJS.LTS -e
winget install --id ezwinports.make -e
winget install --id jqlang.jq -e

# golang-migrate (run in a new terminal so PATH refreshes)
go install -tags 'postgres' github.com/golang-migrate/migrate/v4/cmd/migrate@latest
```

Create the roles with **pgAdmin** or `psql` (installed with PostgreSQL), using the same `CREATE ROLE` / `CREATE DATABASE` statements as above. Then, from the repo root in PowerShell:

```powershell
migrate -path server/migrations -database "postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable" up
cd server
$env:TRACPARC_DATABASE_URL = "postgres://tracparc_app:tracparc_app_dev@localhost:5432/tracparc?sslmode=disable"
$env:TRACPARC_DEV_AUTH = "true"
$env:TRACPARC_JWT_SECRET = "dev-secret"
go run ./cmd/tracparc
```

> **Docker alternative:** install [Docker Desktop for Windows](https://www.docker.com/products/docker-desktop/) with the WSL 2 backend, then `make docker-up` from PowerShell or WSL.

---

### Running the client

The client is an Expo app. From `client/`:

```bash
cd client
npm ci                  # or: bun install
npx expo start          # press w for web, a for Android, i for iOS (macOS)
```

| Target | Command | Requires |
|---|---|---|
| Web | `npx expo start --web` | Any OS, a modern browser |
| Android | `npx expo run:android` | Android Studio + an emulator or device |
| iOS | `npx expo run:ios` | **macOS + Xcode** (iOS is code-only in the pilot; see below) |

To point the client at a running API, set `EXPO_PUBLIC_API_BASE_URL` (for example `http://localhost:8080`). It is baked in at build time, so rebuild after changing it.

> **iOS note:** the codebase supports iOS, but the project period validates Android and web only. Building for iOS needs a Mac.

### Environment variables

`.env.example` documents every setting. The essentials for local development:

| Variable | Purpose |
|---|---|
| `TRACPARC_DATABASE_URL` | Request-path connection, using the **non-owner** `tracparc_app` role |
| `TRACPARC_NOTIFY_DATABASE_URL` | Notification dispatcher connection (maintenance role) |
| `TRACPARC_HTTP_ADDR` | API listen address, default `:8080` |
| `TRACPARC_JWT_SECRET` | Signs access tokens. Required unless `TRACPARC_DEV_AUTH=true` |
| `TRACPARC_DEV_AUTH` | Local-only header auth bypass. **Never enable in production** |
| `TRACPARC_TWILIO_*` | Optional SMS gateway. Unset means messages are logged only |

Secrets belong in `.env`, which is git-ignored. Never commit credentials.

## 🧪 Testing

The suite is layered, from pure logic to a running device. Everything runs against disposable state, and no test writes to the production database.

| Layer | Command | Needs a running server? |
|---|---|---|
| Unit (Go) | `make test-unit` | No |
| Integration (real router + RLS) | `make test-integration` | DB only |
| System (black-box HTTP journey) | `make test-system` | Yes |
| E2E (Maestro, device flows) | `make test-e2e` | Yes, plus emulator or device |
| Load (k6) | see `tests/k6/README.md` | Yes |
| API collection (Bruno) | see `bruno/README.md` | Yes |

```bash
make test-all        # unit + integration: the fast, self-contained gate
```

Client checks:

```bash
cd client
npm run typecheck    # TypeScript
npm test             # Jest
npm run lint         # ESLint (Expo config)
```

CI runs the unit, integration and system layers on every pull request.

## ❓ FAQ

### 🐳 The container stack

**Do I need Docker?**

No — Docker is the fastest path, not a requirement. The API, the database and the client
also run directly from source (see [Development setup](#-development-setup)). Docker is
what lets a reviewer see the whole system on a machine with no Go, Node or PostgreSQL
installed.

**Can I get the Android or iOS app as a Docker image?**

No. An APK/IPA is not a container: the Android runtime *is* the device, and an iOS build
needs macOS. Docker covers the **server, the database and the web client** — the web build
is the same React Native codebase the phones run. The phone app is built through EAS or a
local Gradle build and run on an emulator, a device or a device farm.

**Which ports does the stack use?**

API `8080`, web `8082`, PostgreSQL `5432`. Override them with `API_PORT`, `WEB_PORT` and
`DB_PORT` in `.env`.

**The web client loads but every request fails — why?**

The API address is baked into the bundle at build time (`EXPO_PUBLIC_API_BASE_URL`), so a
bundle built for `localhost` cannot reach an API on another host. Rebuild the web image
with the right address:

```bash
EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:8080 docker compose build web
docker compose up -d
```

**"SharedArrayBuffer is not defined" when saving on the web — why?**

The offline outbox uses `expo-sqlite`'s synchronous web API, which needs
`SharedArrayBuffer`. Browsers only expose it to cross-origin-isolated pages, so
the web server must send these headers on the HTML response:

```
Cross-Origin-Embedder-Policy: credentialless
Cross-Origin-Opener-Policy: same-origin
```

`client/metro.config.js` adds them in development (including the SPA HTML
fallback), and `client/nginx.conf` adds them to the Docker web image. For any
other production host, configure the same headers there. Verify with
`window.crossOriginIsolated === true`; a page that is not isolated cannot save
to the on-device outbox.

**Use `http://localhost:8082` for the web client.** A plain `http://<LAN-IP>`
URL is not a secure context, so the browser hides `SharedArrayBuffer` even
when the headers are present. LAN/phone testing needs HTTPS (for example an
HTTPS tunnel for both the web client and the API); the Android/iOS apps do not
have this restriction.

**Why does the seed service log "database already seeded (4 users) — skipping"?**

The fixtures are not idempotent, so the seed runs once against an empty database and then
skips. That guard is what lets you re-run `docker compose up` without the stack dying on a
duplicate key. `make docker-reset` deletes the volume and seeds from scratch.

**`docker compose up` fails with "permission denied" on the Docker socket.**

Your user is not in the `docker` group: `sudo usermod -aG docker $USER`, then log out and
back in.

**How do I check that the stack is healthy?**

```bash
docker compose ps                      # every service healthy or running
curl localhost:8080/healthz            # -> ok
docker compose logs -f api
```

The API image contains no curl or shell, so it probes its own `/healthz` through a
`-health` flag — the container's health status is the same answer.

**Can I build for an Apple Silicon or ARM machine?**

`make docker-buildx` builds `linux/amd64` and `linux/arm64` and writes OCI archives to
`dist/`. It needs the buildx plugin (`docker buildx version`).

### 🔐 Accounts and access

**How do I sign in?**

With any of the demo accounts listed in [Quick start](#-quick-start-docker) and the
password `tracparc2026`. Password sign-in is the everyday path; the one-time code is for
first sign-in, password reset, the 30-day re-verification and step-up verification before
a loss report.

**Where do I get the one-time code?**

By SMS once a gateway is configured. The container stack configures no gateway, so the API
logs it — `docker compose logs api | grep "otp issued"`. The API never returns the code in
a response; that is deliberate.

**Does the container stack use the dev-auth header bypass?**

No. `TRACPARC_DEV_AUTH` is off there, so the stack exercises the real JWT login path. The
header bypass (`X-User-Id`, `X-Sacco-Id`, `X-Role`) exists only for local test runs.

**Which database role does the API use?**

The request path connects as `tracparc_app`, an ordinary role without `BYPASSRLS`, so
PostgreSQL row-level security scopes every query to the caller's SACCO. The notification
dispatcher connects as the maintenance role, because it must see every tenant's pending
rows. Migrations run as the owner role.

### 🗄️ Data and guarantees

**Can two SACCOs share one database?**

Yes — that is the design. One schema for every SACCO, `sacco_id` on every operational
table, and isolation enforced by the database rather than by a `WHERE` clause.

**Why can I not edit a parcel's status?**

By design. Status is derived from the append-only custody log, and the database rejects
updates and deletes on custody rows. The log is the evidence that settles a dispute, so
editing it would destroy the very thing the system exists to provide.

**What happens to events recorded while the phone is offline?**

They queue in the device's SQLite outbox and sync on reconnect. Each event carries a
client-generated unique ID, so a retry never creates a duplicate record.

**How do I wipe the database and start over?**

`make docker-reset` for the container stack, `make db-test-reset` for a local PostgreSQL
test database. Both rebuild the schema from the migrations and re-apply the seed.

**How do I run the migrations myself?**

```bash
migrate -path server/migrations \
  -database 'postgres://tracparc_owner@localhost:5432/tracparc?sslmode=disable' up
```

Run it from the repository root. The API never migrates itself — in the container stack a
separate one-shot `migrate` service does it before the API starts.

### 📱 Mobile and devices

**Can I run the end-to-end suite?**

`make test-e2e` runs the Maestro flows and needs a running API plus an emulator or a
device.

**How do I point the mobile app at a different API?**

`EXPO_PUBLIC_API_BASE_URL` is read at build time in Expo apps, so rebuild the app after
changing it.

## 📁 Project layout

```
tracparc/
├── server/                 # Go + Gin API — one binary
│   ├── cmd/tracparc/       # main.go — wiring, routes, graceful shutdown
│   ├── internal/           # config · db · auth · custody · notify · track
│   └── migrations/         # golang-migrate: versioned .up.sql / .down.sql
├── client/                 # Expo / React Native app
│   ├── app/                # Expo Router screens (auth, tracking)
│   ├── src/                # components, features, theme, lib
│   ├── outbox.ts           # SQLite outbox + sync engine (drain, backoff, park)
│   └── gps_outbox.ts       # offline GPS fixes, retry-safe by device time
├── tests/                  # fixtures, system suite, k6 load tests
├── bruno/                  # API collection (Bruno)
├── demo/pilot-registry/    # sample SACCO reference data (CSV)
├── docker/postgres/        # database image and init scripts
├── docker-compose.yml      # db → migrate → seed → api → web
├── Dockerfile              # API image (distroless)
└── Makefile                # build, test, demo and docker tasks
```

The [Makefile](Makefile) is the authoritative command reference: every target is listed there with a comment explaining what it does.

## 🤝 Contributing

1. Create a branch from `main`: `git checkout -b feature/your-change`.
2. Make your change and keep commits focused.
3. Run `make test-all` and the client checks before pushing.
4. Open a pull request. CI must pass before review.

**Code conventions**

- Comments explain **why**, especially where a guarantee is enforced (for example, in the database rather than the application).
- Identifiers use the lowercase spelling `tracparc` (database, roles, Go module, client database `tracparc.db`).
- Custody rows are append-only. Do not add code that updates or deletes them.

## 🔒 Security

Please **do not open a public issue for a security vulnerability.** Report it privately to the maintainers through GitHub's private vulnerability reporting for this repository.

## 📄 License

No license has been chosen yet. Until one is added, all rights are reserved by the author. Before publishing, pick a license and add a `LICENSE` file.

---

<div align="center">

Built with care for the matatu sector — and for everyone who has ever waited for a parcel that never came.

</div>
