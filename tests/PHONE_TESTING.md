# Testing the client on a physical Android phone (Expo Go)

Step-by-step guide to run the TracPrac React Native client on a real Android
device using the Expo Go app, talking to a local backend. No EAS/dev build is
needed — every native module the app uses ships inside Expo Go for SDK 58.

Two ways to connect are covered: **over WiFi/LAN** (Steps 1–6 below, QR code) and
**over USB** (`adb reverse` — see [Connecting over USB](#connecting-over-usb-adb-reverse)).
USB is a different transport, not a variant of the QR flow: the cable carries an
adb connection rather than a LAN, so the setup differs. Expo's official docs
only document USB for *development builds*; the Expo-Go-over-USB path below is a
well-established `adb reverse` technique.

## How the pieces connect (read this first)

There are **two separate servers**, on **two different ports**. This is the
single most common source of confusion:

| Process | Port | Started by | Purpose |
|---|---|---|---|
| Backend API (JWT mode) | **8081** | `go run`/binary | Serves `/v1/*`. The app's `EXPO_PUBLIC_API_URL` points here. |
| Metro bundler | **8082** | `npx expo start --lan` | Serves the JS bundle + QR code. Expo auto-picked 8082 because 8081 was taken by the backend. |
| Backend API (test scripts) | 8080 | existing test server | `DEV_AUTH=true` header mode, used by Bruno / system tests. Leave it alone. |

The phone loads the app from **Metro on 8082** (that's what the QR encodes), and
the running app calls the **backend on 8081**. Both ports must be reachable
from the phone over the LAN.

> If you stop the backend on 8081 and restart Metro later, Expo may grab 8081
> for itself. The QR still works, but `EXPO_PUBLIC_API_URL` must still point to
> whatever port the **backend** is on — it is baked into the bundle at build
> time and is unrelated to Metro's port.

## Prerequisites

- Android phone and this machine on the **same WiFi/LAN** (guest WiFi or
  client isolation will break it).
- Expo Go installed on the phone (Play Store).
- Firewall allows inbound TCP **8081**, **8082**, and Metro's websocket port
  (**8083**) — if the phone can't connect, this is the first thing to check.
- Seeded test database (`tracparc_test`) — the fixture users are listed below,
  and they share the demo password `tracparc2026` (`make demo-password`).

## Step 1 — Backend on 8081 (JWT mode, OTP logged)

The phone client is JWT/Bearer only — it never sends the `X-User-*` dev headers.
So the server it talks to **must** run with `DEV_AUTH=false`. Because there is
no SMS gateway yet, `TRACPARC_EXPOSE_OTP=true` makes it log the 6-digit code so
you can complete login manually. (This flag is for local device testing only —
never enable it in a real deployment; the server prints a loud warning.)

From the repo root, if not already running:

```sh
cd server
TRACPARC_DATABASE_URL='postgres://tracparc_app@localhost:5432/tracparc_test?sslmode=disable' \
TRACPARC_NOTIFY_DATABASE_URL='postgres://tracparc_owner@localhost:5432/tracparc_test?sslmode=disable' \
TRACPARC_HTTP_ADDR=:8081 \
TRACPARC_JWT_SECRET=dev-checkpoint-secret \
TRACPARC_DEV_AUTH=false \
TRACPARC_EXPOSE_OTP=true \
TRACPARC_REGISTRY_API_URL=http://127.0.0.1:8090 \
TRACPARC_REGISTRY_CSV_DIR=/home/countkaris/Codespace/tracparc/demo/pilot-registry/csv \
go run ./cmd/tracparc
```

Confirm it's up: `curl http://localhost:8081/healthz` → `200`.

## Step 2 — Find your machine's LAN IP

```sh
ip -4 addr show | grep -oP 'inet \K[\d.]+' | grep -v '127.0.0.1'
```

Currently `192.168.100.4`. Use whatever it shows — the phone cannot use
`localhost` or `10.0.2.2` (that's the emulator host alias).

## Step 3 — Start Metro pointed at the backend

From `client/`:

```sh
cd client
EXPO_PUBLIC_API_URL=http://192.168.100.4:8081 npx expo start --lan --port 8082
```

- `EXPO_PUBLIC_API_URL` is **inlined into the bundle at build time** — it must be
  set when Metro starts, and it points to the **backend (8081)**, not Metro.
- `--lan` makes the QR encode the LAN IP so the phone can reach Metro.
- `--port 8082` pins Metro's port so it doesn't drift if 8081 frees up.

Leave Metro running. Note the QR code in the terminal.

## Step 4 — Connect the phone

1. On the Android phone, open **Expo Go**.
2. Scan the QR code from the Metro terminal.
   - Phone must be on the same WiFi. If scanning fails, in Expo Go use
     "Enter URL manually" and type the `exp://192.168.100.4:8082` address shown
     in the Metro output.
3. Wait for the bundle to load. If it hangs, the firewall is blocking 8082/8083.

## Step 5 — Log in

Seeded users in `tracparc_test`:

| Phone | Name | Role |
|---|---|---|
| `+254700000001` | Amina Otieno | parcel_ops_manager |
| `+254700000002` | Joseph Kimani | vehicle_crew |
| `+254700000004` | Grace Wanjiru | sender |
| `+254700000005` | Faith Achieng | depot_handler |

They share **one** password — `tracparc2026` — so a demo never depends on
reading a one-time code out of a log while presenting:

1. On the login screen enter the phone, e.g. `+254700000001`.
2. Enter the password `tracparc2026` and tap **Sign in**.

If the database predates the demo credential, apply it once:

```sh
cd ~/Codespace/tracparc
make demo-password OWNER_URL='postgres://tracparc_owner@localhost:5432/tracparc_test?sslmode=disable'
```

The one-time code still exists for recovery — **"Sign in with a code instead"**
on the login screen. Request the code, then read it from the **8081 backend**
log:

```sh
grep 'otp issued' /tmp/opencode/tracparc-phone-server.log | tail -1
```

Each new request overwrites the code — use the latest `code=NNNNNN`. After
login the app auto-refreshes tokens, so one login lasts the whole session.

## Step 6 — Smoke test

- **Parcels** tab → list → open a parcel → timeline renders.
- **Register** a parcel (route_id `1` — manual numeric entry is a known gap).
- **Offline guarantee (the important one on hardware):**
  1. Custody capture → fill a form (e.g. `in_transit`, depot `Nakuru`) → save →
     "saved on device".
  2. Toggle airplane mode on.
  3. Outbox tab → event shows `pending` / "Saved on device".
  4. Kill and relaunch the app → event is still in the outbox (confirms the
     offline queue survives a restart).
  5. Airplane mode off → Outbox → **Sync now** → event becomes `synced`.
- **Public tracking:** navigate in-app (the `tracparc://` deep link only works
  in a standalone build, not Expo Go).
- **Theme:** toggle System / Light / Dark on the login or home screen.

## Connecting over USB (adb reverse)

USB works, but it is **not** the same mechanism as the WiFi/QR flow above:

- **WiFi/QR:** the phone reaches the PC over the LAN at `192.168.100.4`.
- **USB:** the cable carries an **adb** connection, not a LAN. Expo Go still
  loads the app from a URL, so `adb reverse` maps the *phone's* `localhost:PORT`
  to the *PC's* `localhost:PORT`. You then open the app at `localhost`, which
  travels over the USB tunnel.

The catch: `EXPO_PUBLIC_API_URL` is baked into the bundle at build time. The
WiFi bundle points at `http://192.168.100.4:8081`; over USB that LAN IP won't
resolve from the phone, so you must rebuild with `http://localhost:8081`. WiFi
and USB are therefore **mutually exclusive** — each needs its own bundle.

### Option A — Expo Go over USB via `adb reverse` (quick iteration, stays on Expo Go)

**One-time machine setup (already done here):** `adb` is symlinked onto PATH
(`~/.local/bin/adb`), the adb server is running, and `tests/usb-connect.sh` does
steps 2–3 below in one command.

**If the phone shows `no permissions` / `unauthorized` / no device:** Arch has
logind `uaccess` but no Android vendor-ID udev rules installed. Install them once
(needs your password): `sudo pacman -S android-udev`, then unplug/replug the
phone. (Alternatively accept the "Allow USB debugging" prompt on the phone.)

1. **Enable USB debugging** on the phone: Settings → About phone → tap *Build
   number* 7× → Developer options → **USB debugging ON**. Plug in the cable
   (choose *File transfer / MTP* if prompted).
2. **Verify the connection:**
   ```sh
   adb devices
   # <serial>  device
   ```
   If it shows `unauthorized`, accept the prompt on the phone.
3. **Forward both ports** — the backend (8081) and Metro (8082). Either run the
   helper, or the commands manually:
   ```sh
   bash tests/usb-connect.sh      # does the forwards + prints next steps
   # or manually:
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:8082 tcp:8082
   adb reverse --list
   ```
4. **Restart Metro with the localhost API URL** (so the bundle calls the backend
   over the USB tunnel):
   ```sh
   cd client
   EXPO_PUBLIC_API_URL=http://localhost:8081 npx expo start --port 8082
   ```
   Leave `--lan` off — the phone reaches Metro at `localhost:8082`, not a LAN IP.
5. **On the phone:** open Expo Go → **Enter URL manually** → `http://localhost:8082`.
6. **Log in** as `+254700000001`; read the OTP from the 8081 backend log
   (`grep 'otp issued' /tmp/opencode/tracparc-phone-server.log | tail -1`).

Caveats:
- `adb reverse` forwards **localhost only**, not the LAN IP.
- The forwards reset when the cable is unplugged or the phone reboots — re-run
  `bash tests/usb-connect.sh` each time.
- Set the forwards **before** opening the app in Expo Go.
- To go back to WiFi, restart Metro with the LAN URL (Step 3) and scan the QR.

### Option B — Development build over USB (official Expo path; needed for custom native modules / real builds)

Expo describes Expo Go as "a playground for students and learners... limited and
not useful for building production-grade projects." For pilot/UAT or anything
requiring custom native code, use a local development build instead. With the
device connected and `adb devices` showing it:

```sh
cd client
npx expo install expo-dev-client
npx expo run:android
```

This needs **JDK 17** and **Android Studio** with SDK platform 36 (Android 16) —
both available here. `expo run:android` builds and installs a real APK, after
which Metro connects to that app over USB automatically. This is the path for a
standalone build (and the only way the `tracparc://` deep link works).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| QR loads but API calls fail / 401 | `EXPO_PUBLIC_API_URL` wrong or stale | Restart Metro with the correct URL (Step 3); it's baked at build time. |
| App never loads / hangs on QR | Firewall or not same WiFi | Open 8082 + 8083; confirm same LAN. |
| 401 "X-User-Id and X-Sacco-Id required" | App reached the 8080 dev-header server | Point `EXPO_PUBLIC_API_URL` at **8081**, not 8080. |
| No OTP code in log | `TRACPARC_EXPOSE_OTP` not set on the 8081 server | Restart backend with the flag (Step 1). |
| "code sent" but code rejected | Used an old code | Re-request and use the latest line from the log. |
| USB: app loads but API calls fail | Bundle still points at the LAN IP | Restart Metro with `EXPO_PUBLIC_API_URL=http://localhost:8081` (USB Option A step 4). |
| USB: `localhost:8082` won't open in Expo Go | `adb reverse` not set or was reset | Re-run both `adb reverse tcp:...` commands; check `adb reverse --list`. |
| `adb devices` shows `unauthorized` | USB debugging not trusted | Accept the "Allow USB debugging" prompt on the phone. |

## Stopping everything

```sh
# Metro
pkill -f 'expo start --lan'
# 8081 backend (find by port)
ss -ltnp | grep ':8081 '   # kill the listed pid
```
