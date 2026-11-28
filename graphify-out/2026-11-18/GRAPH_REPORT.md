# Graph Report - tracparc  (2026-11-18)

## Corpus Check
- 145 files · ~60,742 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 18 file(s) not represented in the graph (top: .bru 7, .csv 7, (none) 3)

## Summary
- 922 nodes · 2776 edges · 67 communities (47 shown, 20 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 79 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `15687c13`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- main.go
- sync.test.ts
- buildTracking
- outbox.ts
- myLoyalty
- auth.go
- testing.T
- AGENTS.md — TracPrac development home
- TracPrac — development home
- gps.test.ts
- syncService.ts
- tracparc/main.go
- tracparc/server
- useTheme
- analytics.tsx
- expo
- render.tsx
- dependencies
- dispatcher.go
- endpoints
- capture.ts
- index.ts
- package.json
- testdb.ts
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
- [id].tsx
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
- ingest.go
- expo-sqlite
- expo-status-bar
- config_handlers.go
- api/main.go
- generate.py
- analytics.tsx
- react-native-worklets@0.13.0
- zustand
- history.tsx
- Demo scenarios
- captureCustody
- expo-crypto
- expo-image@~58.0.18
- react-native-maps@^1.29.11
- react-native-reanimated@4.7.1
- react-native-safe-area-context
- pilot-registry-api

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 87 edges
2. `react` - 54 edges
3. `Screen()` - 53 edges
4. `react-native` - 48 edges
5. `Pool` - 44 edges
6. `main()` - 38 edges
7. `spacing` - 36 edges
8. `LoadingState()` - 35 edges
9. `ErrorState()` - 34 edges
10. `Card()` - 32 edges

## Surprising Connections (you probably didn't know these)
- `1. API pull → partial mirror, badged `source=api`` --references--> `APIAdapter`  [INFERRED]
  demo/pilot-registry/README.md → server/internal/configsource/source.go
- `configRole()` --calls--> `identityOf()`  [INFERRED]
  server/cmd/tracparc/config_handlers.go → server/cmd/tracparc/main.go
- `postImport()` --calls--> `identityOf()`  [INFERRED]
  server/cmd/tracparc/config_handlers.go → server/cmd/tracparc/main.go
- `postImport()` --calls--> `respondErr()`  [INFERRED]
  server/cmd/tracparc/config_handlers.go → server/cmd/tracparc/main.go
- `main()` --calls--> `postImport()`  [INFERRED]
  server/cmd/tracparc/main.go → server/cmd/tracparc/config_handlers.go

## Import Cycles
- None detected.

## Communities (67 total, 20 thin omitted)

### Community 0 - "main.go"
Cohesion: 0.23
Nodes (32): getConfigDomain(), getConfigState(), getConflicts(), getImportReports(), getRegistryDomain(), analytics(), callerPhone(), crmCustomer() (+24 more)

### Community 1 - "sync.test.ts"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 2 - "buildTracking"
Cohesion: 0.25
Nodes (4): buildTracking(), getPublicTracking(), trackingFromRow(), trackRow

### Community 3 - "outbox.ts"
Cohesion: 0.19
Nodes (11): CaptureInput, drain(), DrainOptions, OutboxRow, OutboxStatus, Sender, unknownOutcome(), OutboxSummary (+3 more)

### Community 4 - "myLoyalty"
Cohesion: 0.50
Nodes (8): discountFor(), myLoyalty(), Accrue(), DeliveredCount(), EffectiveTiers(), Tier, NextTier(), TierFor()

### Community 5 - "auth.go"
Cohesion: 0.16
Nodes (13): authenticate(), refreshSession(), requestOtp(), verifyOtp(), Hash(), IssueAccess(), NewCode(), NewRefreshToken() (+5 more)

### Community 6 - "testing.T"
Cohesion: 0.09
Nodes (30): TestRefreshTTL(), TestTicket(), TestTransitionForwardOnly(), TestValidIssue(), TestNormalizePlate(), TestParseStages(), TestResultCounts(), TestValidateAllRateGridCompleteness() (+22 more)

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
Cohesion: 0.15
Nodes (14): GPS_SCHEMA, GpsCaptureInput, GpsDrainOptions, GpsHttpError, GpsPing, GpsRow, GpsSender, GpsStatus (+6 more)

### Community 11 - "tracparc/main.go"
Cohesion: 0.14
Nodes (6): newParcelCode(), newUUID(), postParcel(), rateLimit(), apiError, identity

### Community 13 - "useTheme"
Cohesion: 0.15
Nodes (42): ComplaintDetail(), Complaints(), shortDate(), statusTone, styles, CrmCustomerScreen(), RecentParcel, styles (+34 more)

### Community 14 - "analytics.tsx"
Cohesion: 0.07
Nodes (34): onSubmit(), onSubmit(), AppNavigation(), AuthGate(), isPublic(), PUBLIC_PATHS, queryClient, RootLayout() (+26 more)

### Community 15 - "expo"
Cohesion: 0.09
Nodes (21): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+13 more)

### Community 16 - "render.tsx"
Cohesion: 0.16
Nodes (13): analyticsPayload, mockedGetAnalytics, mockedCapture, lossReportPayload, mockedGetLossReport, loyaltyPayload, mockedGetMyLoyalty, mockedGetParcel (+5 more)

### Community 17 - "dependencies"
Cohesion: 0.10
Nodes (21): dependencies, expo-font@~58.0.12, expo-location@~58.0.22, expo-print@~58.0.9, expo-router@~58.0.32, expo-sharing@~58.0.23, @expo/vector-icons@^15.1.1, react@19.3.0 (+13 more)

### Community 18 - "dispatcher.go"
Cohesion: 0.39
Nodes (4): LogSender, Sender, drainOnce(), Run()

### Community 19 - "endpoints"
Cohesion: 0.12
Nodes (16): @tanstack/react-query@^5.108.0, analyticsKey(), useAnalytics(), lossReportKey(), useLossReport(), loyaltyKey(), useLoyalty(), NOTIFICATIONS_PAGE_SIZE (+8 more)

### Community 20 - "capture.ts"
Cohesion: 0.28
Nodes (11): submit(), useMyParcels(), parcelKey(), useParcel(), cachedParcelId(), key(), rememberParcel(), resolveParcelId() (+3 more)

### Community 21 - "index.ts"
Cohesion: 0.07
Nodes (49): styles, AppLayout(), styles, ADMIN_ROLES, styles, Tone, ButtonProps, DangerButton() (+41 more)

### Community 22 - "package.json"
Cohesion: 0.12
Nodes (16): axios@^1.21.1, expo-asset@~58.0.21, @expo-google-fonts/inter@^0.4.2, react-dom@19.3.0, react-native-gesture-handler@~3.3.0, react-native-web@^0.21.4, main, name (+8 more)

### Community 23 - "testdb.ts"
Cohesion: 0.24
Nodes (7): SCHEMA, SqliteDatabase, SqliteParam, SqliteStatement, openDatabase(), openGpsDatabase(), wrap()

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
Cohesion: 0.40
Nodes (4): EVENT_FORMS, EventFormSpec, FieldSpec, formFor()

### Community 35 - "[id].tsx"
Cohesion: 0.25
Nodes (6): Action, OPS_ROLES, statusTone, styles, useComplaint(), useMyComplaints()

### Community 36 - "context.Context"
Cohesion: 0.08
Nodes (38): APIAdapter, ConfigState, Conflict, FileImporter, ImportReport, Report, Result, Row (+30 more)

### Community 37 - "tiers.tsx"
Cohesion: 0.10
Nodes (40): act(), ISSUE_TYPES, issueLabel, IssueType, NewComplaint(), submit(), styles, Ticket (+32 more)

### Community 39 - "ThemeProvider.tsx"
Cohesion: 0.14
Nodes (24): deliveryIcon, deliveryTone, relativeTime(), styles, paperDarkTheme, paperLightTheme, ThemeContext, ThemeContextValue (+16 more)

### Community 45 - "registry.test.tsx"
Cohesion: 0.11
Nodes (16): conflict, conflictEntry, mockBack, mockedGetConfigConflicts, mockedGetConfigDomain, mockedGetConfigState, mockedGetImportReports, mockedPostImport (+8 more)

### Community 47 - "ingest.go"
Cohesion: 0.19
Nodes (11): Event, IllegalTransition, Result, Transition(), ValidIssue(), Ingest(), IngestTx(), NewReleaseCode() (+3 more)

### Community 50 - "config_handlers.go"
Cohesion: 0.16
Nodes (6): adapterFor(), configRole(), postImport(), Config, Load(), Connect()

### Community 51 - "api/main.go"
Cohesion: 0.21
Nodes (7): registry, authorized(), logRequests(), main(), serveDomain(), serveMeta(), writeJSON()

### Community 52 - "generate.py"
Cohesion: 0.24
Nodes (4): build_api_slice(), build_csvs(), build_workbook(), cell()

### Community 53 - "analytics.tsx"
Cohesion: 0.29
Nodes (9): AnalyticsDashboard(), AnalyticsScreen(), BreakdownTable(), formatPct(), styles, TileKey, TILES, VolumeTable() (+1 more)

### Community 58 - "history.tsx"
Cohesion: 0.25
Nodes (8): outcomeTone(), RegistryHistoryScreen(), styles, Tone, ToneChip(), useConfigState(), useImportReports(), ImportReportRow

### Community 59 - "Demo scenarios"
Cohesion: 0.20
Nodes (9): 1. API pull → partial mirror, badged `source=api`, 2. Workbook/CSV import → dry-run → review queue → one transaction → audit report, 3. Stop the API → dispatch continues, staleness is visible, 4. Excel-only onboarding (no SACCO system), Demo scenarios, Layout, Notes, The two sources (and why they differ) (+1 more)

### Community 60 - "captureCustody"
Cohesion: 0.28
Nodes (7): save(), captureGps(), drainGps(), isRejection(), capture(), captureCustody(), capturePosition()

## Knowledge Gaps
- **3 isolated node(s):** `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 292 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `index.ts` to `notifications-screen.test.tsx`, `[id].tsx`, `tiers.tsx`, `ThemeProvider.tsx`, `syncService.ts`, `useTheme`, `analytics.tsx`, `registry.test.tsx`, `render.tsx`, `dependencies`, `analytics.tsx`, `package.json`, `history.tsx`, `crm.test.tsx`, `complaints.test.tsx`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server` to the rest of the system?**
  _3 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `sync.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `react` connect `index.ts` to `notifications-screen.test.tsx`, `[id].tsx`, `outbox.ts`, `tiers.tsx`, `ThemeProvider.tsx`, `useTheme`, `analytics.tsx`, `registry.test.tsx`, `render.tsx`, `dependencies`, `analytics.tsx`, `package.json`, `history.tsx`, `crm.test.tsx`, `complaints.test.tsx`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Should `testing.T` be split into smaller, more focused modules?**
  _Cohesion score 0.09446693657219973 - nodes in this community are weakly interconnected._
- **Why does `useTheme()` connect `useTheme` to `[id].tsx`, `tiers.tsx`, `ThemeProvider.tsx`, `analytics.tsx`, `index.ts`, `analytics.tsx`, `history.tsx`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `tracparc/main.go` be split into smaller, more focused modules?**
  _Cohesion score 0.14210526315789473 - nodes in this community are weakly interconnected._