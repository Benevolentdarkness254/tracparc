# Graph Report - tracparc  (2026-11-24)

## Corpus Check
- 165 files · ~76,376 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 64 file(s) not represented in the graph (top: .bru 52, .csv 7, (none) 4)

## Summary
- 1139 nodes · 3247 edges · 80 communities (56 shown, 24 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 91 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ea051826`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Pool
- sync.test.ts
- adapter.ts
- outbox.ts
- Testing the client on a physical Android phone (Expo Go)
- api/main.go
- testing.T
- AGENTS.md — TracPrac development home
- TracPrac — development home
- gps.test.ts
- syncService.ts
- index.ts
- tracparc/server
- Chips.tsx
- useAuthStore
- expo
- render.tsx
- dependencies
- env
- endpoints
- capture.ts
- ThemeProvider.tsx
- package.json
- endpoints.ts
- devDependencies
- (app)/index.tsx
- scripts
- source.go
- compilerOptions
- metro.config.js
- complaints.test.tsx
- client/AGENTS.md
- crm.test.tsx
- tracparc/main.go
- eventForms.ts
- scenario
- context.Context
- react
- maestro/README.md
- useTheme
- rates-screen.test.tsx
- expo-clipboard@~58.0.4
- adapter.ts
- ingest.go
- expo-linking@~58.0.17
- registry.test.tsx
- expo-location@~58.0.22
- usb-connect.sh
- @expo/metro-runtime@~58.0.17
- normalizeKePhone
- expo-font
- config_handlers.go
- generate.py
- expo-print@~58.0.9
- routes.tsx
- zustand
- react-dom@19.3.0
- Demo scenarios
- go_pkg_time
- expo-crypto
- myLoyalty
- analytics.test.tsx
- expo-constants@~58.0.16
- notifications-screen.test.tsx
- pilot-registry-api
- index.ts
- config.js
- expo-sqlite
- TracPrac test suite
- Bruno API collection
- useNotifications.ts
- run.sh
- react-native-gesture-handler@~3.3.0
- useLossReport.ts
- expo-asset@~58.0.21
- expo-secure-store
- @react-native-community/netinfo
- react-native-worklets@0.13.0

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 87 edges
2. `Screen()` - 56 edges
3. `react` - 55 edges
4. `react-native` - 49 edges
5. `Pool` - 47 edges
6. `NewRouter()` - 44 edges
7. `spacing` - 38 edges
8. `ErrorState()` - 36 edges
9. `LoadingState()` - 35 edges
10. `Domain` - 35 edges

## Surprising Connections (you probably didn't know these)
- `Layers` --references--> `NewRouter()`  [INFERRED]
  tests/README.md → server/cmd/tracparc/main.go
- `1. API pull → partial mirror, badged `source=api`` --references--> `APIAdapter`  [INFERRED]
  demo/pilot-registry/README.md → server/internal/configsource/source.go
- `Config (config.js)` --references--> `devHeaders()`  [INFERRED]
  tests/k6/README.md → tests/k6/config.js
- `Config (config.js)` --references--> `authHeaders()`  [INFERRED]
  tests/k6/README.md → tests/k6/config.js
- `newTestRouter()` --calls--> `NewRouter()`  [INFERRED]
  server/cmd/tracparc/integration_test.go → server/cmd/tracparc/main.go

## Import Cycles
- None detected.

## Communities (80 total, 24 thin omitted)

### Community 0 - "Pool"
Cohesion: 0.21
Nodes (35): configRole(), getConfigDomain(), getConfigState(), getConflicts(), getImportReports(), getRegistryDomain(), postImport(), putConfigDomain() (+27 more)

### Community 1 - "sync.test.ts"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 2 - "adapter.ts"
Cohesion: 0.19
Nodes (7): GPS_SCHEMA, SCHEMA, SqliteParam, SqliteStatement, openDatabase(), openGpsDatabase(), wrap()

### Community 3 - "outbox.ts"
Cohesion: 0.27
Nodes (7): CaptureInput, DrainOptions, OutboxRow, OutboxStatus, Sender, SendResult, OutboxSummary

### Community 4 - "Testing the client on a physical Android phone (Expo Go)"
Cohesion: 0.13
Nodes (14): Connecting over USB (adb reverse), How the pieces connect (read this first), Option A — Expo Go over USB via `adb reverse` (quick iteration, stays on Expo Go), Option B — Development build over USB (official Expo path; needed for custom native modules / real builds), Prerequisites, Step 1 — Backend on 8081 (JWT mode, OTP logged), Step 2 — Find your machine's LAN IP, Step 3 — Start Metro pointed at the backend (+6 more)

### Community 5 - "api/main.go"
Cohesion: 0.23
Nodes (7): registry, authorized(), logRequests(), main(), serveDomain(), serveMeta(), writeJSON()

### Community 6 - "testing.T"
Cohesion: 0.08
Nodes (53): activeConfigRows(), configRowValue(), crewHeaders(), doJSON(), newTestRouter(), opsHeaders(), rateRowsByDestination(), senderHeaders() (+45 more)

### Community 7 - "AGENTS.md — TracPrac development home"
Cohesion: 0.33
Nodes (5): AGENTS.md — TracPrac development home, Conventions, Non-negotiables (from the proposal — do not change silently), Ownership rule (this is what keeps the two homes honest), Stack

### Community 8 - "TracPrac — development home"
Cohesion: 0.40
Nodes (4): API testing, First commands, Layout, TracPrac — development home

### Community 9 - "gps.test.ts"
Cohesion: 0.18
Nodes (8): db, dup, id1, id2, parkedRow, pending, seen, stillPending

### Community 10 - "syncService.ts"
Cohesion: 0.16
Nodes (17): drainGps(), GpsCaptureInput, GpsDrainOptions, GpsHttpError, GpsPing, GpsRow, GpsSender, GpsStatus (+9 more)

### Community 11 - "index.ts"
Cohesion: 0.11
Nodes (25): styles, ButtonProps, DangerButton(), Variant, Column, styles, FormFieldProps, styles (+17 more)

### Community 13 - "Chips.tsx"
Cohesion: 0.47
Nodes (5): Dot(), OutboxBadge(), PillLabel(), syncLabel, SyncState

### Community 14 - "useAuthStore"
Cohesion: 0.09
Nodes (26): AppNavigation(), AuthGate(), isPublic(), PUBLIC_PATHS, queryClient, RootLayout(), styles, axios@^1.21.1 (+18 more)

### Community 15 - "expo"
Cohesion: 0.09
Nodes (21): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+13 more)

### Community 16 - "render.tsx"
Cohesion: 0.20
Nodes (11): mockedRequest, mockPush, mockedCapture, lossReportPayload, mockedGetLossReport, loyaltyPayload, mockedGetMyLoyalty, mockedGetParcel (+3 more)

### Community 17 - "dependencies"
Cohesion: 0.10
Nodes (21): dependencies, expo-haptics@~58.0.8, expo-image@~58.0.18, expo-router@~58.0.32, expo-status-bar@~58.0.5, @expo/ui@~58.0.29, @expo/vector-icons@^15.1.1, react@19.3.0 (+13 more)

### Community 18 - "env"
Cohesion: 0.05
Nodes (36): APP_URL, MIGRATE, MIGRATIONS, OWNER_URL, PGPASSWORD, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+28 more)

### Community 19 - "endpoints"
Cohesion: 0.16
Nodes (11): analyticsKey(), useAnalytics(), useMyComplaints(), loyaltyKey(), useLoyalty(), parcelKey(), useParcel(), ratesKey() (+3 more)

### Community 20 - "capture.ts"
Cohesion: 0.28
Nodes (12): save(), capture(), useMyParcels(), cachedParcelId(), captureCustody(), key(), rememberParcel(), resolveParcelId() (+4 more)

### Community 21 - "ThemeProvider.tsx"
Cohesion: 0.18
Nodes (20): paperDarkTheme, paperLightTheme, ThemeContext, ThemeContextValue, ThemeModeState, useThemeMode, brand, darkColors (+12 more)

### Community 22 - "package.json"
Cohesion: 0.12
Nodes (16): expo-camera@~58.0.14, @expo-google-fonts/inter@^0.4.2, expo-sharing@~58.0.23, react-native-qrcode-svg@^6.3.54, react-native-safe-area-context@~5.11.1, react-native-svg@15.16.0, main, name (+8 more)

### Community 23 - "endpoints.ts"
Cohesion: 0.12
Nodes (16): ConfigStateRow, ConflictQueueEntry, CrmCustomer, CrmTier, ImportConflict, LossReport, Loyalty, LoyaltyEntry (+8 more)

### Community 24 - "devDependencies"
Cohesion: 0.14
Nodes (14): devDependencies, jest-expo@~58.0.15, msw@^3.0.6, @testing-library/react-native@^14.1.0, @types/jest@^30.0.0, @types/node@^26.6.6, @types/react@~19.3.0, typescript@~6.0.3 (+6 more)

### Community 25 - "(app)/index.tsx"
Cohesion: 0.21
Nodes (11): greeting(), Home(), primaryRoute(), ROLE_LABELS, styles, itemsForRole(), ICONS, LABELS (+3 more)

### Community 26 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, lint, start, test, test:engines, typecheck (+1 more)

### Community 27 - "source.go"
Cohesion: 0.15
Nodes (14): authenticate(), refreshSession(), requestOtp(), verifyOtp(), Hash(), IssueAccess(), NewCode(), NewRefreshToken() (+6 more)

### Community 28 - "compilerOptions"
Cohesion: 0.25
Nodes (7): compilerOptions, allowImportingTsExtensions, noUncheckedIndexedAccess, strict, types, extends, expo/tsconfig.base

### Community 29 - "metro.config.js"
Cohesion: 0.29
Nodes (5): config, {getDefaultConfig}, path, expo@~58.0.26, expo

### Community 30 - "complaints.test.tsx"
Cohesion: 0.29
Nodes (5): mockedGetMyComplaint, mockedGetMyComplaints, mockedPatchComplaint, mockedRaiseComplaint, Complaint

### Community 31 - "client/AGENTS.md"
Cohesion: 0.33
Nodes (5): Building with EAS, Commands, Expo has changed — do not trust your training data, Navigation & Routing, Rules

### Community 32 - "crm.test.tsx"
Cohesion: 0.22
Nodes (7): customerPayload, mockedGetCrmCustomer, mockedGetCrmTiers, mockedPutCrmTiers, mockPush, mockUseRouter, tiersPayload

### Community 33 - "tracparc/main.go"
Cohesion: 0.11
Nodes (13): buildTracking(), cors(), getPublicTracking(), newParcelCode(), newUUID(), postParcel(), rateLimit(), requestLog() (+5 more)

### Community 34 - "eventForms.ts"
Cohesion: 0.38
Nodes (5): styles, EVENT_FORMS, EventFormSpec, FieldSpec, formFor()

### Community 35 - "scenario"
Cohesion: 0.08
Nodes (25): image, options, K6_BASE_URL, scenario, jobs, k6, container, env (+17 more)

### Community 36 - "context.Context"
Cohesion: 0.08
Nodes (42): APIAdapter, ConfigState, Conflict, FileImporter, ImportReport, Report, Result, RunOutcome (+34 more)

### Community 37 - "react"
Cohesion: 0.10
Nodes (25): shortDate(), statusTone, styles, ISSUE_TYPES, issueLabel, IssueType, styles, Ticket (+17 more)

### Community 39 - "useTheme"
Cohesion: 0.05
Nodes (109): AnalyticsDashboard(), AnalyticsScreen(), BreakdownTable(), formatPct(), styles, TileKey, TILES, VolumeTable() (+101 more)

### Community 40 - "rates-screen.test.tsx"
Cohesion: 0.25
Nodes (6): fullGrid, mockedGetRates, mockedPutConfig, mockedRetireConfig, mockRole, mockUseAuthStore

### Community 42 - "adapter.ts"
Cohesion: 0.43
Nodes (4): captureGps(), capturePosition(), openAppDatabase(), wrapDatabase()

### Community 43 - "ingest.go"
Cohesion: 0.21
Nodes (10): Event, IllegalTransition, Result, Transition(), ValidIssue(), Ingest(), IngestTx(), NewReleaseCode() (+2 more)

### Community 45 - "registry.test.tsx"
Cohesion: 0.08
Nodes (22): COUNT_KEYS, DOMAIN_OPTIONS, ImportVars, SOURCE_OPTIONS, styles, Tone, conflict, conflictEntry (+14 more)

### Community 51 - "config_handlers.go"
Cohesion: 0.13
Nodes (5): adapterFor(), main(), Config, Load(), Connect()

### Community 52 - "generate.py"
Cohesion: 0.24
Nodes (4): build_api_slice(), build_csvs(), build_workbook(), cell()

### Community 54 - "routes.tsx"
Cohesion: 0.25
Nodes (7): ADMIN_ROLES, parseStages(), RouteDraft, styles, useImportReports(), useRegistryDomain(), RegistryRow

### Community 59 - "Demo scenarios"
Cohesion: 0.20
Nodes (9): 1. API pull → partial mirror, badged `source=api`, 2. Workbook/CSV import → dry-run → review queue → one transaction → audit report, 3. Stop the API → dispatch continues, staleness is visible, 4. Excel-only onboarding (no SACCO system), Demo scenarios, Layout, Notes, The two sources (and why they differ) (+1 more)

### Community 60 - "go_pkg_time"
Cohesion: 0.29
Nodes (4): LogSender, Sender, drainOnce(), Run()

### Community 62 - "myLoyalty"
Cohesion: 0.50
Nodes (8): discountFor(), myLoyalty(), Accrue(), DeliveredCount(), EffectiveTiers(), Tier, NextTier(), TierFor()

### Community 63 - "analytics.test.tsx"
Cohesion: 0.40
Nodes (3): analyticsPayload, mockedGetAnalytics, Analytics

### Community 65 - "notifications-screen.test.tsx"
Cohesion: 0.33
Nodes (4): mockedGetNotifications, mockPush, mockUseRouter, AppNotification

### Community 67 - "index.ts"
Cohesion: 0.12
Nodes (21): AppLayout(), styles, OfflineBanner(), styles, AppNavigation(), AppRole, CUSTOMER, DEPOT (+13 more)

### Community 68 - "config.js"
Cohesion: 0.16
Nodes (13): authHeaders(), BASE_URL, devHeaders(), PARCEL_CODE, THRESHOLDS, options, options, Before running (+5 more)

### Community 70 - "TracPrac test suite"
Cohesion: 0.25
Nodes (7): CI, Integration database (`tracparc_test`), Layers, Prerequisites, Running against a live server, Test controls (why they exist), TracPrac test suite

### Community 71 - "Bruno API collection"
Cohesion: 0.29
Nodes (6): Auth modes — two environments, Bruno API collection, Layout, Prerequisites, Rate limiting, Running

### Community 72 - "useNotifications.ts"
Cohesion: 0.67
Nodes (3): NOTIFICATIONS_PAGE_SIZE, notificationsKey(), useNotifications()

### Community 73 - "run.sh"
Cohesion: 0.70
Nodes (4): call(), check(), jget(), run.sh script

## Knowledge Gaps
- **3 isolated node(s):** `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 398 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **24 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `outbox.ts`, `index.ts`, `Chips.tsx`, `useAuthStore`, `render.tsx`, `dependencies`, `ThemeProvider.tsx`, `package.json`, `(app)/index.tsx`, `complaints.test.tsx`, `crm.test.tsx`, `eventForms.ts`, `useTheme`, `rates-screen.test.tsx`, `registry.test.tsx`, `routes.tsx`, `analytics.test.tsx`, `notifications-screen.test.tsx`, `index.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `sync.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `index.ts` to `crm.test.tsx`, `notifications-screen.test.tsx`, `eventForms.ts`, `index.ts`, `react`, `useTheme`, `rates-screen.test.tsx`, `syncService.ts`, `registry.test.tsx`, `useAuthStore`, `render.tsx`, `dependencies`, `ThemeProvider.tsx`, `routes.tsx`, `package.json`, `(app)/index.tsx`, `complaints.test.tsx`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `Testing the client on a physical Android phone (Expo Go)` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `useTheme()` connect `useTheme` to `eventForms.ts`, `index.ts`, `react`, `index.ts`, `registry.test.tsx`, `useAuthStore`, `Chips.tsx`, `ThemeProvider.tsx`, `routes.tsx`, `(app)/index.tsx`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `testing.T` be split into smaller, more focused modules?**
  _Cohesion score 0.07643600180913614 - nodes in this community are weakly interconnected._