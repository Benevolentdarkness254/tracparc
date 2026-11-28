# Graph Report - tracparc  (2026-11-19)

## Corpus Check
- 158 files · ~66,680 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 64 file(s) not represented in the graph (top: .bru 52, .csv 7, (none) 4)

## Summary
- 1054 nodes · 2948 edges · 66 communities (46 shown, 20 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 83 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3577e00e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tracparc/main.go
- sync.test.ts
- track/[code].tsx
- outbox.ts
- Testing the client on a physical Android phone (Expo Go)
- testing.T
- AGENTS.md — TracPrac development home
- TracPrac — development home
- gps.test.ts
- syncService.ts
- tracparc/server
- useTheme
- analytics.tsx
- expo
- render.tsx
- dependencies
- env
- endpoints
- capture.ts
- index.ts
- package.json
- devDependencies
- endpoints.ts
- scripts
- crm.test.tsx
- compilerOptions
- metro.config.js
- complaints.test.tsx
- client/AGENTS.md
- useCrm.ts
- notifications-screen.test.tsx
- eventForms.ts
- scenario
- context.Context
- tiers.tsx
- maestro/README.md
- ThemeProvider.tsx
- expo-camera@~58.0.14
- expo-clipboard@~58.0.4
- expo-constants@~58.0.16
- expo-haptics@~58.0.8
- expo-linking@~58.0.17
- registry.test.tsx
- expo-secure-store
- expo-sqlite
- expo-status-bar
- generate.py
- analytics.tsx
- react-native-worklets@0.13.0
- zustand
- Screen
- Demo scenarios
- captureCustody
- expo-crypto
- expo-image@~58.0.18
- react-native-maps@^1.29.11
- react-native-reanimated@4.7.1
- react-native-safe-area-context
- pilot-registry-api
- index.ts
- config.js
- TracPrac test suite
- Bruno API collection
- run.sh

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 87 edges
2. `react` - 54 edges
3. `Screen()` - 53 edges
4. `react-native` - 48 edges
5. `Pool` - 45 edges
6. `NewRouter()` - 41 edges
7. `spacing` - 36 edges
8. `LoadingState()` - 35 edges
9. `ErrorState()` - 34 edges
10. `Card()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `Layers` --references--> `NewRouter()`  [INFERRED]
  tests/README.md → server/cmd/tracparc/main.go
- `1. API pull → partial mirror, badged `source=api`` --references--> `APIAdapter`  [INFERRED]
  demo/pilot-registry/README.md → server/internal/configsource/source.go
- `IngestTx()` --calls--> `Known()`  [INFERRED]
  server/internal/custody/ingest.go → server/internal/custody/state.go
- `Config (config.js)` --references--> `devHeaders()`  [INFERRED]
  tests/k6/README.md → tests/k6/config.js
- `Config (config.js)` --references--> `authHeaders()`  [INFERRED]
  tests/k6/README.md → tests/k6/config.js

## Import Cycles
- None detected.

## Communities (66 total, 20 thin omitted)

### Community 0 - "tracparc/main.go"
Cohesion: 0.05
Nodes (81): Event, Result, LogSender, Sender, adapterFor(), configRole(), getConfigDomain(), getConfigState() (+73 more)

### Community 1 - "sync.test.ts"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 2 - "track/[code].tsx"
Cohesion: 0.29
Nodes (9): LocationPanel(), PublicTrack(), EVENT_LABELS, formatAt(), styles, Timeline(), TimelineEvent, usePublicTrack() (+1 more)

### Community 3 - "outbox.ts"
Cohesion: 0.21
Nodes (9): CaptureInput, drain(), DrainOptions, OutboxRow, OutboxStatus, Sender, SendResult, unknownOutcome() (+1 more)

### Community 4 - "Testing the client on a physical Android phone (Expo Go)"
Cohesion: 0.17
Nodes (11): How the pieces connect (read this first), Prerequisites, Step 1 — Backend on 8081 (JWT mode, OTP logged), Step 2 — Find your machine's LAN IP, Step 3 — Start Metro pointed at the backend, Step 4 — Connect the phone, Step 5 — Log in, Step 6 — Smoke test (+3 more)

### Community 6 - "testing.T"
Cohesion: 0.06
Nodes (45): IllegalTransition, crewHeaders(), doJSON(), newTestRouter(), opsHeaders(), senderHeaders(), TestIntegration_AuthOTPRequest(), TestIntegration_Health() (+37 more)

### Community 7 - "AGENTS.md — TracPrac development home"
Cohesion: 0.33
Nodes (5): AGENTS.md — TracPrac development home, Conventions, Non-negotiables (from the proposal — do not change silently), Ownership rule (this is what keeps the two homes honest), Stack

### Community 8 - "TracPrac — development home"
Cohesion: 0.40
Nodes (4): API testing, First commands, Layout, TracPrac — development home

### Community 9 - "gps.test.ts"
Cohesion: 0.15
Nodes (12): db, dup, id1, id2, parkedRow, pending, seen, stillPending (+4 more)

### Community 10 - "syncService.ts"
Cohesion: 0.13
Nodes (16): GPS_SCHEMA, GpsCaptureInput, GpsDrainOptions, GpsHttpError, GpsPing, GpsRow, GpsSender, GpsStatus (+8 more)

### Community 13 - "useTheme"
Cohesion: 0.13
Nodes (32): CrmCustomerScreen(), RecentParcel, styles, LossReportScreen(), styles, LoyaltyScreen(), styles, OutboxScreen() (+24 more)

### Community 14 - "analytics.tsx"
Cohesion: 0.09
Nodes (26): AppNavigation(), AuthGate(), isPublic(), PUBLIC_PATHS, queryClient, RootLayout(), styles, adoptTokens() (+18 more)

### Community 15 - "expo"
Cohesion: 0.09
Nodes (21): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+13 more)

### Community 16 - "render.tsx"
Cohesion: 0.13
Nodes (16): analyticsPayload, mockedGetAnalytics, mockedRequest, mockPush, mockBack, mockedVerify, mockedCapture, lossReportPayload (+8 more)

### Community 17 - "dependencies"
Cohesion: 0.10
Nodes (21): dependencies, expo-font@~58.0.12, expo-location@~58.0.22, expo-print@~58.0.9, expo-router@~58.0.32, expo-sharing@~58.0.23, @expo/vector-icons@^15.1.1, react@19.3.0 (+13 more)

### Community 18 - "env"
Cohesion: 0.05
Nodes (36): APP_URL, MIGRATE, MIGRATIONS, OWNER_URL, PGPASSWORD, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+28 more)

### Community 19 - "endpoints"
Cohesion: 0.14
Nodes (14): @tanstack/react-query@^5.108.0, analyticsKey(), useAnalytics(), lossReportKey(), useLossReport(), loyaltyKey(), useLoyalty(), NOTIFICATIONS_PAGE_SIZE (+6 more)

### Community 20 - "capture.ts"
Cohesion: 0.20
Nodes (17): save(), capture(), useOutbox(), useMyParcels(), parcelKey(), useParcel(), cachedParcelId(), captureCustody() (+9 more)

### Community 21 - "index.ts"
Cohesion: 0.12
Nodes (25): outcomeTone(), RegistryHistoryScreen(), styles, Tone, ToneChip(), ButtonProps, DangerButton(), styles (+17 more)

### Community 22 - "package.json"
Cohesion: 0.12
Nodes (16): axios@^1.21.1, expo-asset@~58.0.21, @expo-google-fonts/inter@^0.4.2, react-dom@19.3.0, react-native-gesture-handler@~3.3.0, react-native-web@^0.21.4, main, name (+8 more)

### Community 24 - "devDependencies"
Cohesion: 0.14
Nodes (14): devDependencies, jest-expo@~58.0.15, msw@^3.0.6, @testing-library/react-native@^14.1.0, @types/jest@^30.0.0, @types/node@^26.6.6, @types/react@~19.3.0, typescript@~6.0.3 (+6 more)

### Community 25 - "endpoints.ts"
Cohesion: 0.12
Nodes (16): CrmCustomer, CrmTier, ImportConflict, LossReport, Loyalty, LoyaltyEntry, MyParcel, ParcelDetail (+8 more)

### Community 26 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, lint, start, test, test:engines, typecheck (+1 more)

### Community 27 - "crm.test.tsx"
Cohesion: 0.22
Nodes (7): customerPayload, mockedGetCrmCustomer, mockedGetCrmTiers, mockedPutCrmTiers, mockPush, mockUseRouter, tiersPayload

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

### Community 32 - "useCrm.ts"
Cohesion: 0.53
Nodes (5): crmCustomerKey(), crmTiersKey(), isValidPhone(), useCrmCustomer(), useCrmTiers()

### Community 33 - "notifications-screen.test.tsx"
Cohesion: 0.33
Nodes (4): mockedGetNotifications, mockPush, mockUseRouter, AppNotification

### Community 34 - "eventForms.ts"
Cohesion: 0.50
Nodes (3): EVENT_FORMS, EventFormSpec, FieldSpec

### Community 35 - "scenario"
Cohesion: 0.08
Nodes (25): image, options, K6_BASE_URL, scenario, jobs, k6, container, env (+17 more)

### Community 36 - "context.Context"
Cohesion: 0.06
Nodes (45): registry, APIAdapter, ConfigState, Conflict, FileImporter, ImportReport, Report, Result (+37 more)

### Community 37 - "tiers.tsx"
Cohesion: 0.09
Nodes (42): ISSUE_TYPES, issueLabel, IssueType, NewComplaint(), submit(), styles, Ticket, CrmHomeScreen() (+34 more)

### Community 39 - "ThemeProvider.tsx"
Cohesion: 0.18
Nodes (20): paperDarkTheme, paperLightTheme, ThemeContext, ThemeContextValue, ThemeModeState, useThemeMode, darkColors, darkStatusColors (+12 more)

### Community 45 - "registry.test.tsx"
Cohesion: 0.11
Nodes (16): conflict, conflictEntry, mockBack, mockedGetConfigConflicts, mockedGetConfigDomain, mockedGetConfigState, mockedGetImportReports, mockedPostImport (+8 more)

### Community 52 - "generate.py"
Cohesion: 0.24
Nodes (4): build_api_slice(), build_csvs(), build_workbook(), cell()

### Community 53 - "analytics.tsx"
Cohesion: 0.26
Nodes (10): AnalyticsDashboard(), AnalyticsScreen(), BreakdownTable(), formatPct(), styles, TileKey, TILES, VolumeTable() (+2 more)

### Community 58 - "Screen"
Cohesion: 0.10
Nodes (25): Action, ComplaintDetail(), act(), OPS_ROLES, statusTone, styles, Complaints(), shortDate() (+17 more)

### Community 59 - "Demo scenarios"
Cohesion: 0.20
Nodes (9): 1. API pull → partial mirror, badged `source=api`, 2. Workbook/CSV import → dry-run → review queue → one transaction → audit report, 3. Stop the API → dispatch continues, staleness is visible, 4. Excel-only onboarding (no SACCO system), Demo scenarios, Layout, Notes, The two sources (and why they differ) (+1 more)

### Community 60 - "captureCustody"
Cohesion: 0.40
Nodes (4): captureGps(), drainGps(), isRejection(), capturePosition()

### Community 67 - "index.ts"
Cohesion: 0.14
Nodes (23): Home(), primaryRoute(), ROLE_LABELS, AppLayout(), styles, Column, styles, OfflineBanner() (+15 more)

### Community 68 - "config.js"
Cohesion: 0.16
Nodes (13): authHeaders(), BASE_URL, devHeaders(), PARCEL_CODE, THRESHOLDS, options, options, Before running (+5 more)

### Community 70 - "TracPrac test suite"
Cohesion: 0.25
Nodes (7): CI, Integration database (`tracparc_test`), Layers, Prerequisites, Running against a live server, Test controls (why they exist), TracPrac test suite

### Community 71 - "Bruno API collection"
Cohesion: 0.29
Nodes (6): Auth modes — two environments, Bruno API collection, Layout, Prerequisites, Rate limiting, Running

### Community 73 - "run.sh"
Cohesion: 0.70
Nodes (4): call(), check(), jget(), run.sh script

## Knowledge Gaps
- **3 isolated node(s):** `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 366 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `index.ts` to `notifications-screen.test.tsx`, `track/[code].tsx`, `index.ts`, `outbox.ts`, `tiers.tsx`, `ThemeProvider.tsx`, `useTheme`, `analytics.tsx`, `registry.test.tsx`, `render.tsx`, `dependencies`, `analytics.tsx`, `package.json`, `Screen`, `crm.test.tsx`, `complaints.test.tsx`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tracparc/main.go` be split into smaller, more focused modules?**
  _Cohesion score 0.0545996477442081 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `index.ts` to `notifications-screen.test.tsx`, `track/[code].tsx`, `index.ts`, `tiers.tsx`, `ThemeProvider.tsx`, `syncService.ts`, `useTheme`, `analytics.tsx`, `registry.test.tsx`, `render.tsx`, `dependencies`, `analytics.tsx`, `package.json`, `Screen`, `crm.test.tsx`, `complaints.test.tsx`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `sync.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `dependencies` connect `dependencies` to `react-native-reanimated@4.7.1`, `react-native-safe-area-context`, `expo-camera@~58.0.14`, `expo-clipboard@~58.0.4`, `expo-constants@~58.0.16`, `expo-haptics@~58.0.8`, `expo-linking@~58.0.17`, `expo-secure-store`, `expo-sqlite`, `expo-status-bar`, `expo-crypto`, `endpoints`, `zustand`, `package.json`, `react-native-worklets@0.13.0`, `metro.config.js`, `expo-image@~58.0.18`, `react-native-maps@^1.29.11`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `testing.T` be split into smaller, more focused modules?**
  _Cohesion score 0.059395801331285206 - nodes in this community are weakly interconnected._