# Graph Report - tracparc  (2026-11-29)

## Corpus Check
- 173 files · ~76,212 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 64 file(s) not represented in the graph (top: .bru 52, .csv 7, (none) 4)
- WARNING: 64 of 237 files seen (27%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 1215 nodes · 3394 edges · 90 communities (54 shown, 36 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 124 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Config Domain Adapters
- Go Integration Tests
- Database Schema & Migrations
- Rates Screen
- Project Governance & Principles
- Complaints & Parcels Screens
- App Shell & Home
- Complaint Capture & Custody
- API Server Config & Handlers
- CI Pipeline (pr.yml)
- Rates UI Components
- CRM Screens
- Complaint Detail & Notifications
- Go DB & Sync Utilities
- k6 Load Test Workflow
- Auth & Crypto Config
- App Icon Configuration
- GPS Outbox Engine
- Auth & Custody Screen Tests
- Registry Screen Tests
- Parcel Detail & Loyalty Screens
- Client Dependencies
- Registry Screens
- API Endpoint Types
- Sync Engine Tests
- Client Package Manifest
- Server Main & Logging
- Complaint Domain Logic
- API Main & Routing
- Parcel Capture Hooks
- Client Dev Dependencies
- SQLite Adapter & Preferences
- k6 Test Scripts
- Data Query Hooks
- Test DB Helpers
- Registry Data Generator
- Analytics Dashboard
- GPS Outbox Tests
- Outbox Engine
- OTP & Session Auth
- Loyalty Domain Logic
- CRM Tests
- Client npm Scripts
- Complaints Tests
- SQLite Statement Wrappers
- TypeScript Config
- Metro Bundler Config
- Token Decoding & Auth State
- Notifications Screen Test
- Analytics Screen Test
- Test Run Script
- App Icon Artwork
- Client UUID Crypto
- Android Icon Background Layer
- Android Icon Foreground Layer
- Loyalty Query Hook
- Parcel Query Hook
- Rates Query Hook
- expo-asset Dependency
- Inter Font Dependency
- expo-image Dependency
- expo-linking Dependency
- expo-print Dependency
- expo-secure-store Dependency
- expo-sharing Dependency
- expo-sqlite Dependency
- react-dom Dependency
- NetInfo Dependency
- react-native-maps Dependency
- QR Code Dependency
- Reanimated Dependency
- react-native-svg Dependency
- react-native-web Dependency
- Zustand Dependency
- USB Connect Script
- Android Monochrome Icon
- Splash Icon
- Pilot Registry API
- Server Module

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 87 edges
2. `react` - 54 edges
3. `Screen()` - 54 edges
4. `Pool` - 48 edges
5. `react-native` - 47 edges
6. `NewRouter()` - 43 edges
7. `spacing` - 37 edges
8. `ErrorState()` - 36 edges
9. `LoadingState()` - 35 edges
10. `type` - 35 edges

## Surprising Connections (you probably didn't know these)
- `Integration Database tracparc_test` --semantically_similar_to--> `Stable external_id Reconciliation Anchor`  [INFERRED] [semantically similar]
  tests/README.md → demo/pilot-registry/README.md
- `Append-Only Custody Event Log` --conceptually_related_to--> `Bruno API Collection`  [INFERRED]
  AGENTS.md → bruno/README.md
- `Flash Builder Bulk Implementer` --conceptually_related_to--> `Expo Router Navigation`  [INFERRED]
  .opencode/agents/flash-builder.md → client/AGENTS.md
- `Flash Builder Bulk Implementer` --shares_data_with--> `Repository Layout`  [INFERRED]
  .opencode/agents/flash-builder.md → README.md
- `Flash Builder Bulk Implementer` --conceptually_related_to--> `Layered Test Suite`  [INFERRED]
  .opencode/agents/flash-builder.md → tests/README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Dev-header vs JWT/Bearer auth mode switching** — bruno_readme_auth_modes, tests_readme_test_controls, tests_k6_readme_config, tests_phone_testing_two_servers [EXTRACTED]
- **Read-only SACCO integration and stale mirror workflow** — agents_sacco_read_only_integration, demo_pilot_registry_readme_read_only_integration, demo_pilot_registry_readme_two_sources, demo_pilot_registry_readme_dry_run_review_queue, demo_pilot_registry_readme_staleness, demo_pilot_registry_readme_excel_onboarding [EXTRACTED]
- **Layered test stack (unit/integration/system/E2E/load/API)** — tests_readme_test_suite, tests_readme_ci, bruno_readme_collection, tests_k6_readme_k6_tests, client_maestro_readme_maestro_flows, tests_phone_testing_expo_go [EXTRACTED]

## Communities (90 total, 36 thin omitted)

### Community 0 - "Config Domain Adapters"
Cohesion: 0.09
Nodes (42): APIAdapter, ConfigState, Conflict, Domain, FileImporter, ImportReport, Report, Result (+34 more)

### Community 1 - "Go Integration Tests"
Cohesion: 0.08
Nodes (53): activeConfigRows(), configRowValue(), crewHeaders(), doJSON(), newTestRouter(), opsHeaders(), rateRowsByDestination(), senderHeaders() (+45 more)

### Community 2 - "Database Schema & Migrations"
Cohesion: 0.07
Nodes (51): bookings, complaints, crew_active_user_uq, crew_external_uq, crew_members, custody_events, custody_events_append_only, custody_events_parcel_idx (+43 more)

### Community 3 - "Rates Screen"
Cohesion: 0.05
Nodes (43): act(), submit(), groupsFromRates(), RatesScreen(), onRetire(), onSave(), refresh(), startEditing() (+35 more)

### Community 4 - "Project Governance & Principles"
Cohesion: 0.08
Nodes (35): Flash Builder Bulk Implementer, TracPrac Naming Conventions, TracPrac Technology Stack, Bruno Auth Modes (Dev-Headers vs JWT), Bruno API Collection, Bruno Numeric Execution Order and Chained State, Bruno Rate Limiting Notes, Continuous Native Generation (+27 more)

### Community 5 - "Complaints & Parcels Screens"
Cohesion: 0.10
Nodes (35): Complaints(), renderRow(), shortDate(), statusTone, styles, MyParcels(), renderRow(), styles (+27 more)

### Community 6 - "App Shell & Home"
Cohesion: 0.10
Nodes (34): greeting(), Home(), primaryRoute(), ROLE_LABELS, styles, AppLayout(), styles, OfflineBanner() (+26 more)

### Community 7 - "Complaint Capture & Custody"
Cohesion: 0.10
Nodes (30): ISSUE_TYPES, issueLabel, IssueType, NewComplaint(), styles, Ticket, CustodyCaptureScreen(), styles (+22 more)

### Community 8 - "API Server Config & Handlers"
Cohesion: 0.23
Nodes (33): Pool, configRole(), getConfigDomain(), getConfigState(), getConflicts(), getImportReports(), getRegistryDomain(), postImport() (+25 more)

### Community 9 - "CI Pipeline (pr.yml)"
Cohesion: 0.05
Nodes (36): APP_URL, MIGRATE, MIGRATIONS, OWNER_URL, PGPASSWORD, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+28 more)

### Community 10 - "Rates UI Components"
Cohesion: 0.10
Nodes (28): DraftGroup, EDIT_ROLES, Size, SIZES, styles, ActionButton(), ButtonProps, DangerButton() (+20 more)

### Community 11 - "CRM Screens"
Cohesion: 0.15
Nodes (23): CrmCustomerScreen(), RecentParcel, styles, CrmHomeScreen(), styles, CrmTiersScreen(), renderRow(), save() (+15 more)

### Community 12 - "Complaint Detail & Notifications"
Cohesion: 0.11
Nodes (20): ACTION_ROLES, ComplaintDetailScreen(), styles, deliveryIcon, deliveryTone, NotificationsScreen(), renderRow(), relativeTime() (+12 more)

### Community 13 - "Go DB & Sync Utilities"
Cohesion: 0.09
Nodes (14): buildTracking(), cors(), getPublicParcel(), getPublicTracking(), newParcelCode(), newUUID(), postParcel(), rateLimit() (+6 more)

### Community 14 - "k6 Load Test Workflow"
Cohesion: 0.08
Nodes (25): image, options, K6_BASE_URL, scenario, jobs, k6, container, env (+17 more)

### Community 15 - "Auth & Crypto Config"
Cohesion: 0.12
Nodes (7): Config, adapterFor(), authenticate(), IssueAccess(), ParseAccess(), TestAccessRoundTrip(), TestParseRejectsGarbage()

### Community 16 - "App Icon Configuration"
Cohesion: 0.09
Nodes (21): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+13 more)

### Community 17 - "GPS Outbox Engine"
Cohesion: 0.15
Nodes (17): captureGps(), drainGps(), GPS_SCHEMA, GpsCaptureInput, GpsDrainOptions, GpsHttpError, GpsPing, GpsRow (+9 more)

### Community 18 - "Auth & Custody Screen Tests"
Cohesion: 0.16
Nodes (14): mockedRequest, mockPush, mockBack, mockedVerify, mockedCapture, lossReportPayload, mockedGetLossReport, loyaltyPayload (+6 more)

### Community 19 - "Registry Screen Tests"
Cohesion: 0.09
Nodes (19): conflict, conflictEntry, mockBack, mockedGetConfigConflicts, mockedGetConfigDomain, mockedGetConfigState, mockedGetImportReports, mockedPostImport (+11 more)

### Community 20 - "Parcel Detail & Loyalty Screens"
Cohesion: 0.25
Nodes (15): LossReportScreen(), styles, LoyaltyScreen(), styles, ParcelDetailScreen(), styles, LocationPanel(), PublicTrack() (+7 more)

### Community 21 - "Client Dependencies"
Cohesion: 0.10
Nodes (21): dependencies, axios@^1.21.1, expo-camera@~58.0.14, expo-constants@~58.0.16, @expo/metro-runtime@~58.0.17, expo-router@~58.0.32, expo-status-bar@~58.0.5, @expo/ui@~58.0.29 (+13 more)

### Community 22 - "Registry Screens"
Cohesion: 0.16
Nodes (16): RegistryConflictsScreen(), styles, outcomeTone(), RegistryHistoryScreen(), renderRow(), styles, Tone, ToneChip() (+8 more)

### Community 23 - "API Endpoint Types"
Cohesion: 0.11
Nodes (17): Complaint, CrmCustomer, CrmTier, ImportConflict, LossReport, Loyalty, LoyaltyEntry, MyParcel (+9 more)

### Community 24 - "Sync Engine Tests"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 25 - "Client Package Manifest"
Cohesion: 0.12
Nodes (16): expo-clipboard@~58.0.4, expo-font@~58.0.12, expo-haptics@~58.0.8, expo-location@~58.0.22, react-native-gesture-handler@~3.3.0, react-native-worklets@0.13.0, main, name (+8 more)

### Community 26 - "Server Main & Logging"
Cohesion: 0.18
Nodes (7): LogSender, Sender, main(), Load(), Connect(), drainOnce(), Run()

### Community 27 - "Complaint Domain Logic"
Cohesion: 0.20
Nodes (11): Event, IllegalTransition, Result, Transition(), ValidIssue(), Ingest(), IngestTx(), NewReleaseCode() (+3 more)

### Community 28 - "API Main & Routing"
Cohesion: 0.23
Nodes (7): registry, authorized(), logRequests(), main(), serveDomain(), serveMeta(), writeJSON()

### Community 29 - "Parcel Capture Hooks"
Cohesion: 0.22
Nodes (10): save(), submit(), capture(), useMyParcels(), captureCustody(), CaptureRequest, getDb(), parcelIds (+2 more)

### Community 30 - "Client Dev Dependencies"
Cohesion: 0.14
Nodes (14): devDependencies, jest-expo@~58.0.15, msw@^3.0.6, @testing-library/react-native@^14.1.0, @types/jest@^30.0.0, @types/node@^26.6.6, @types/react@~19.3.0, typescript@~6.0.3 (+6 more)

### Community 31 - "SQLite Adapter & Preferences"
Cohesion: 0.23
Nodes (7): getDb(), getPreference(), setPreference(), SqliteDatabase, SqliteParam, SqliteStatement, ThemeProvider()

### Community 32 - "k6 Test Scripts"
Cohesion: 0.26
Nodes (8): authHeaders(), BASE_URL, devHeaders(), PARCEL_CODE, THRESHOLDS, options, options, options

### Community 33 - "Data Query Hooks"
Cohesion: 0.19
Nodes (8): analyticsKey(), useAnalytics(), lossReportKey(), useLossReport(), NOTIFICATIONS_PAGE_SIZE, notificationsKey(), useNotifications(), endpoints

### Community 34 - "Test DB Helpers"
Cohesion: 0.24
Nodes (6): SCHEMA, openDatabase(), openGpsDatabase(), wrap(), bind(), prepare()

### Community 35 - "Registry Data Generator"
Cohesion: 0.24
Nodes (4): build_api_slice(), build_csvs(), build_workbook(), cell()

### Community 36 - "Analytics Dashboard"
Cohesion: 0.29
Nodes (9): AnalyticsDashboard(), AnalyticsScreen(), BreakdownTable(), formatPct(), styles, TileKey, TILES, VolumeTable() (+1 more)

### Community 37 - "GPS Outbox Tests"
Cohesion: 0.18
Nodes (8): db, dup, id1, id2, parkedRow, pending, seen, stillPending

### Community 38 - "Outbox Engine"
Cohesion: 0.24
Nodes (8): CaptureInput, DrainOptions, OutboxRow, OutboxStatus, Sender, SendResult, unknownOutcome(), OutboxSummary

### Community 39 - "OTP & Session Auth"
Cohesion: 0.25
Nodes (8): refreshSession(), requestOtp(), verifyOtp(), Hash(), NewCode(), NewRefreshToken(), TestNewCodeShape(), InTx()

### Community 40 - "Loyalty Domain Logic"
Cohesion: 0.36
Nodes (9): Tier, callerPhone(), discountFor(), myLoyalty(), Accrue(), DeliveredCount(), EffectiveTiers(), NextTier() (+1 more)

### Community 41 - "CRM Tests"
Cohesion: 0.20
Nodes (9): customer, mockedGetCrmCustomer, mockedGetCrmTiers, mockedPutCrmTiers, mockRole, mockUseAuthStore, mockUseLocalSearchParams, tierPayload (+1 more)

### Community 42 - "Client npm Scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, lint, start, test, test:engines, typecheck (+1 more)

### Community 43 - "Complaints Tests"
Cohesion: 0.25
Nodes (7): mockedGetMyComplaint, mockedPatchComplaint, mockedRaiseComplaint, mockRole, mockUseAuthStore, mockUseLocalSearchParams, ticket

### Community 44 - "SQLite Statement Wrappers"
Cohesion: 0.36
Nodes (3): wrapDatabase(), wrapStatement(), bind()

### Community 45 - "TypeScript Config"
Cohesion: 0.25
Nodes (7): compilerOptions, allowImportingTsExtensions, noUncheckedIndexedAccess, strict, types, extends, expo/tsconfig.base

### Community 46 - "Metro Bundler Config"
Cohesion: 0.29
Nodes (5): config, {getDefaultConfig}, path, expo@~58.0.26, expo

### Community 47 - "Token Decoding & Auth State"
Cohesion: 0.43
Nodes (5): AuthState, AccessClaims, base64UrlDecode(), decodeAccessClaims(), isExpired()

### Community 48 - "Notifications Screen Test"
Cohesion: 0.33
Nodes (4): mockedGetNotifications, mockPush, mockUseRouter, AppNotification

### Community 49 - "Analytics Screen Test"
Cohesion: 0.40
Nodes (3): analyticsPayload, mockedGetAnalytics, Analytics

### Community 50 - "Test Run Script"
Cohesion: 0.70
Nodes (4): call(), check(), jget(), run.sh script

### Community 51 - "App Icon Artwork"
Cohesion: 0.67
Nodes (4): TracPrac App Icon, Blue Gradient Palette, Flat Minimal Icon Style, Location Pin Motif

### Community 53 - "Android Icon Background Layer"
Cohesion: 1.00
Nodes (3): Android Adaptive Icon Layer Specification (background/foreground/monochrome), Android Adaptive Icon Background Layer (512x512 RGBA PNG, visual content not viewable), TracPrac Brand Mark Depicted in Background Artwork (AMBIGUOUS - not visually confirmed)

### Community 54 - "Android Icon Foreground Layer"
Cohesion: 0.67
Nodes (3): Android Adaptive Icon Foreground Layer, Android Icon Foreground (512x512 PNG), Unverified Visual Content (glyph/emblem not viewable)

## Ambiguous Edges - Review These
- `Android Adaptive Icon Background Layer (512x512 RGBA PNG, visual content not viewable)` → `TracPrac Brand Mark Depicted in Background Artwork (AMBIGUOUS - not visually confirmed)`  [AMBIGUOUS]
  client/assets/android-icon-background.png · relation: conceptually_related_to
- `TracPrac Brand Mark Depicted in Background Artwork (AMBIGUOUS - not visually confirmed)` → `Android Adaptive Icon Layer Specification (background/foreground/monochrome)`  [AMBIGUOUS]
  client/assets/android-icon-background.png · relation: conceptually_related_to
- `Android Adaptive Icon Foreground Layer` → `Unverified Visual Content (glyph/emblem not viewable)`  [AMBIGUOUS]
  client/assets/android-icon-foreground.png · relation: references

## Knowledge Gaps
- **14 isolated node(s):** `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server`, `TracPrac Naming Conventions`, `Bruno Numeric Execution Order and Chained State` (+9 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 372 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **36 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `Rates UI Components` to `Rates Screen`, `Analytics Dashboard`, `Complaints & Parcels Screens`, `App Shell & Home`, `Complaint Capture & Custody`, `CRM Tests`, `CRM Screens`, `Complaint Detail & Notifications`, `Complaints Tests`, `Notifications Screen Test`, `GPS Outbox Engine`, `Auth & Custody Screen Tests`, `Registry Screen Tests`, `Parcel Detail & Loyalty Screens`, `Client Dependencies`, `Registry Screens`, `Client Package Manifest`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server` to the rest of the system?**
  _14 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Config Domain Adapters` be split into smaller, more focused modules?**
  _Cohesion score 0.0907928388746803 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Rates UI Components` to `Rates Screen`, `Analytics Dashboard`, `Complaints & Parcels Screens`, `App Shell & Home`, `Complaint Capture & Custody`, `Outbox Engine`, `CRM Tests`, `CRM Screens`, `Complaint Detail & Notifications`, `Complaints Tests`, `Notifications Screen Test`, `Analytics Screen Test`, `Auth & Custody Screen Tests`, `Registry Screen Tests`, `Parcel Detail & Loyalty Screens`, `Client Dependencies`, `Registry Screens`, `Client Package Manifest`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `Go Integration Tests` be split into smaller, more focused modules?**
  _Cohesion score 0.07643600180913614 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Android Adaptive Icon Background Layer (512x512 RGBA PNG, visual content not viewable)` and `TracPrac Brand Mark Depicted in Background Artwork (AMBIGUOUS - not visually confirmed)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `TracPrac Brand Mark Depicted in Background Artwork (AMBIGUOUS - not visually confirmed)` and `Android Adaptive Icon Layer Specification (background/foreground/monochrome)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._