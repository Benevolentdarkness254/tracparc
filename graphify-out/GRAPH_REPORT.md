# Graph Report - tracparc  (2026-11-29)

## Corpus Check
- 185 files · ~79,794 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 65 file(s) not represented in the graph (top: .bru 52, .csv 7, (none) 4)
- WARNING: 65 of 250 files seen (26%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 1285 nodes · 3593 edges · 88 communities (52 shown, 36 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 142 edges (avg confidence: 0.84)
- Token cost: 1,720 input · 560 output

## Community Hubs (Navigation)
- Pilot Registry API
- Branding & Config Model
- Complaints & Home Screens
- Database Schema & Migrations
- App Shell & Root Layout
- Complaints & CRM Screens
- Complaint & CRM Detail Screens
- Project Governance & Principles
- Analytics & Loss Report
- API Config & Handlers
- CI Workflow (pr.yml)
- Go DB & Sync Utilities
- Client Auth & Custody Tests
- k6 CI Workflow
- Theme System & Tokens
- Server Go Standard Config
- Auth & OTP Handlers
- Expo App Configuration
- Client Dependencies
- Registry Screen Tests
- Lint & Dev Tooling
- Rates & Branding Screens
- Custody Capture & Import Screens
- Client Package Manifest
- Sync Engine Tests
- GPS Outbox Engine
- API Endpoint Types
- GPS Outbox Tests
- Outbox Engine
- Complaint Domain Logic
- k6 Load Test Scripts
- Data Query Hooks
- SQLite Adapter & Preferences
- Parcel Capture Hooks
- Registry Data Generator
- Rates Screen
- CRM Tests
- Test DB Helpers
- Client npm Scripts
- Notification Dispatcher
- Loyalty Domain Logic
- Branding Editor (Client)
- Complaints Tests
- SQLite Statement Wrappers
- TypeScript Config
- Metro Bundler Config
- Notifications Screen Test
- Logo & Brand Palette
- System Run Script
- Android Foreground Icon
- expo-crypto Dependency
- Phone Validation Utility
- Android Background Icon
- Splash Icon Artwork
- Loyalty Query Hook
- Parcel Query Hook
- Rates Query Hook
- App Icon (Winding Route Mark)
- expo-asset Dependency
- expo-font Dependency
- Inter Font Dependency
- expo-haptics Dependency
- expo-image Dependency
- Metro Runtime Dependency
- expo-secure-store Dependency
- expo-sqlite Dependency
- expo-status-bar Dependency
- NetInfo Dependency
- Gesture Handler Dependency
- react-native-maps Dependency
- Worklets Dependency
- USB Connect Script
- Android Monochrome Icon
- Favicon Artwork
- Pilot Registry API Module
- Server Module

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 89 edges
2. `react` - 57 edges
3. `Screen()` - 56 edges
4. `Pool` - 51 edges
5. `react-native` - 49 edges
6. `NewRouter()` - 46 edges
7. `ErrorState()` - 38 edges
8. `spacing` - 38 edges
9. `LoadingState()` - 37 edges
10. `WithTx()` - 37 edges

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
- **TracPrac Logo Lockup (Mark + Wordmark)** — client_assets_android_icon_foreground_logo_mark, client_assets_android_icon_foreground_wordmark [EXTRACTED 1.00]

## Communities (88 total, 36 thin omitted)

### Community 0 - "Pilot Registry API"
Cohesion: 0.06
Nodes (61): registry, authorized(), logRequests(), main(), serveDomain(), serveMeta(), writeJSON(), activeConfigRows() (+53 more)

### Community 1 - "Branding & Config Model"
Cohesion: 0.08
Nodes (47): Branding, ValidationError, APIAdapter, ConfigState, Conflict, Domain, FileImporter, ImportReport (+39 more)

### Community 2 - "Complaints & Home Screens"
Cohesion: 0.07
Nodes (59): ISSUE_TYPES, issueLabel, IssueType, styles, Ticket, greeting(), Home(), primaryRoute() (+51 more)

### Community 3 - "Database Schema & Migrations"
Cohesion: 0.06
Nodes (54): bookings, complaints, crew_active_user_uq, crew_external_uq, crew_members, custody_events, custody_events_append_only, custody_events_parcel_idx (+46 more)

### Community 4 - "App Shell & Root Layout"
Cohesion: 0.05
Nodes (43): AppNavigation(), AuthGate(), isPublic(), PUBLIC_PATHS, queryClient, RootLayout(), styles, axios@^1.21.1 (+35 more)

### Community 5 - "Complaints & CRM Screens"
Cohesion: 0.09
Nodes (45): AnalyticsScreen(), Complaints(), renderRow(), shortDate(), statusTone, styles, CrmCustomerScreen(), RecentParcel (+37 more)

### Community 6 - "Complaint & CRM Detail Screens"
Cohesion: 0.09
Nodes (42): ComplaintDetailScreen(), act(), NewComplaint(), submit(), CrmHomeScreen(), styles, CrmTiersScreen(), renderRow() (+34 more)

### Community 7 - "Project Governance & Principles"
Cohesion: 0.08
Nodes (35): Flash Builder Bulk Implementer, TracPrac Naming Conventions, TracPrac Technology Stack, Bruno Auth Modes (Dev-Headers vs JWT), Bruno API Collection, Bruno Numeric Execution Order and Chained State, Bruno Rate Limiting Notes, Continuous Native Generation (+27 more)

### Community 8 - "Analytics & Loss Report"
Cohesion: 0.11
Nodes (34): AnalyticsDashboard(), BreakdownTable(), formatPct(), styles, TileKey, TILES, VolumeTable(), LossReportScreen() (+26 more)

### Community 9 - "API Config & Handlers"
Cohesion: 0.22
Nodes (37): Pool, getBranding(), putBranding(), retireBranding(), configRole(), getConfigDomain(), getConfigState(), getConflicts() (+29 more)

### Community 10 - "CI Workflow (pr.yml)"
Cohesion: 0.05
Nodes (36): APP_URL, MIGRATE, MIGRATIONS, OWNER_URL, PGPASSWORD, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+28 more)

### Community 11 - "Go DB & Sync Utilities"
Cohesion: 0.09
Nodes (14): buildTracking(), cors(), getPublicParcel(), getPublicTracking(), newParcelCode(), newUUID(), postParcel(), rateLimit() (+6 more)

### Community 12 - "Client Auth & Custody Tests"
Cohesion: 0.13
Nodes (16): analyticsPayload, mockedGetAnalytics, mockedRequest, mockPush, mockBack, mockedVerify, mockedCapture, lossReportPayload (+8 more)

### Community 13 - "k6 CI Workflow"
Cohesion: 0.08
Nodes (25): image, options, K6_BASE_URL, scenario, jobs, k6, container, env (+17 more)

### Community 14 - "Theme System & Tokens"
Cohesion: 0.17
Nodes (19): paperDarkTheme, paperLightTheme, ThemeContext, ThemeContextValue, ThemeModeState, brand, darkColors, darkStatusColors (+11 more)

### Community 15 - "Server Go Standard Config"
Cohesion: 0.13
Nodes (5): Config, adapterFor(), main(), Load(), Connect()

### Community 16 - "Auth & OTP Handlers"
Cohesion: 0.13
Nodes (14): authenticate(), refreshSession(), requestOtp(), verifyOtp(), Hash(), IssueAccess(), NewCode(), NewRefreshToken() (+6 more)

### Community 17 - "Expo App Configuration"
Cohesion: 0.09
Nodes (22): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, predictiveBackGestureEnabled, expo (+14 more)

### Community 18 - "Client Dependencies"
Cohesion: 0.09
Nodes (23): dependencies, expo-camera@~58.0.14, expo-clipboard@~58.0.4, expo-linking@~58.0.17, expo-print@~58.0.9, expo-router@~58.0.32, @expo/ui@~58.0.29, @expo/vector-icons@^15.1.1 (+15 more)

### Community 19 - "Registry Screen Tests"
Cohesion: 0.09
Nodes (19): conflict, conflictEntry, mockBack, mockedGetConfigConflicts, mockedGetConfigDomain, mockedGetConfigState, mockedGetImportReports, mockedPostImport (+11 more)

### Community 20 - "Lint & Dev Tooling"
Cohesion: 0.10
Nodes (20): { defineConfig }, expoConfig, devDependencies, eslint@^9.0.0, eslint-config-expo@~58.0.4, jest-expo@~58.0.15, msw@^3.0.6, @testing-library/react-native@^14.1.0 (+12 more)

### Community 21 - "Rates & Branding Screens"
Cohesion: 0.11
Nodes (15): ACTION_ROLES, styles, DraftGroup, EDIT_ROLES, Size, SIZES, styles, ADMIN_ROLES (+7 more)

### Community 22 - "Custody Capture & Import Screens"
Cohesion: 0.14
Nodes (15): CustodyCaptureScreen(), styles, COUNT_KEYS, DOMAIN_OPTIONS, ImportVars, RegistryImportScreen(), SOURCE_OPTIONS, styles (+7 more)

### Community 23 - "Client Package Manifest"
Cohesion: 0.11
Nodes (18): expo-constants@~58.0.16, expo-location@~58.0.22, expo-sharing@~58.0.23, react-native-qrcode-svg@^6.3.54, react-native-reanimated@4.7.1, react-native-web@^0.21.4, zustand@^5.1.0, main (+10 more)

### Community 24 - "Sync Engine Tests"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 25 - "GPS Outbox Engine"
Cohesion: 0.16
Nodes (14): GPS_SCHEMA, GpsCaptureInput, GpsDrainOptions, GpsHttpError, GpsPing, GpsRow, GpsSender, GpsStatus (+6 more)

### Community 26 - "API Endpoint Types"
Cohesion: 0.12
Nodes (16): Complaint, CrmCustomer, CrmTier, ImportConflict, LossReport, Loyalty, LoyaltyEntry, MyParcel (+8 more)

### Community 27 - "GPS Outbox Tests"
Cohesion: 0.14
Nodes (11): captureGps(), drainGps(), isRejection(), db, dup, id1, id2, parkedRow (+3 more)

### Community 28 - "Outbox Engine"
Cohesion: 0.19
Nodes (11): CaptureInput, drain(), DrainOptions, OutboxRow, OutboxStatus, SCHEMA, Sender, unknownOutcome() (+3 more)

### Community 29 - "Complaint Domain Logic"
Cohesion: 0.23
Nodes (9): Event, IllegalTransition, Result, ValidIssue(), Ingest(), IngestTx(), NewReleaseCode(), roleMay() (+1 more)

### Community 30 - "k6 Load Test Scripts"
Cohesion: 0.26
Nodes (8): authHeaders(), BASE_URL, devHeaders(), PARCEL_CODE, THRESHOLDS, options, options, options

### Community 31 - "Data Query Hooks"
Cohesion: 0.19
Nodes (8): analyticsKey(), useAnalytics(), lossReportKey(), useLossReport(), NOTIFICATIONS_PAGE_SIZE, notificationsKey(), useNotifications(), endpoints

### Community 32 - "SQLite Adapter & Preferences"
Cohesion: 0.24
Nodes (6): getDb(), getPreference(), setPreference(), SqliteDatabase, SqliteParam, SqliteStatement

### Community 33 - "Parcel Capture Hooks"
Cohesion: 0.24
Nodes (9): save(), submit(), capture(), useMyParcels(), captureCustody(), CaptureRequest, getDb(), parcelIds (+1 more)

### Community 34 - "Registry Data Generator"
Cohesion: 0.24
Nodes (4): build_api_slice(), build_csvs(), build_workbook(), cell()

### Community 35 - "Rates Screen"
Cohesion: 0.22
Nodes (7): groupsFromRates(), RatesScreen(), onRetire(), onSave(), refresh(), startEditing(), rowsFromGroups()

### Community 36 - "CRM Tests"
Cohesion: 0.20
Nodes (9): customer, mockedGetCrmCustomer, mockedGetCrmTiers, mockedPutCrmTiers, mockRole, mockUseAuthStore, mockUseLocalSearchParams, tierPayload (+1 more)

### Community 37 - "Test DB Helpers"
Cohesion: 0.31
Nodes (5): openDatabase(), openGpsDatabase(), wrap(), bind(), prepare()

### Community 38 - "Client npm Scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, lint, start, test, test:engines, typecheck (+1 more)

### Community 39 - "Notification Dispatcher"
Cohesion: 0.36
Nodes (4): LogSender, Sender, drainOnce(), Run()

### Community 40 - "Loyalty Domain Logic"
Cohesion: 0.50
Nodes (8): Tier, discountFor(), myLoyalty(), Accrue(), DeliveredCount(), EffectiveTiers(), NextTier(), TierFor()

### Community 41 - "Branding Editor (Client)"
Cohesion: 0.39
Nodes (7): BrandingForm(), invalidateAll(), onReset(), onSave(), validationError(), ColorSwatch(), isColor()

### Community 42 - "Complaints Tests"
Cohesion: 0.25
Nodes (7): mockedGetMyComplaint, mockedPatchComplaint, mockedRaiseComplaint, mockRole, mockUseAuthStore, mockUseLocalSearchParams, ticket

### Community 43 - "SQLite Statement Wrappers"
Cohesion: 0.36
Nodes (3): wrapDatabase(), wrapStatement(), bind()

### Community 44 - "TypeScript Config"
Cohesion: 0.25
Nodes (7): compilerOptions, allowImportingTsExtensions, noUncheckedIndexedAccess, strict, types, extends, expo/tsconfig.base

### Community 45 - "Metro Bundler Config"
Cohesion: 0.29
Nodes (5): config, {getDefaultConfig}, path, expo@~58.0.26, expo

### Community 46 - "Notifications Screen Test"
Cohesion: 0.33
Nodes (4): mockedGetNotifications, mockPush, mockUseRouter, AppNotification

### Community 47 - "Logo & Brand Palette"
Cohesion: 0.40
Nodes (5): Logo Colour Palette (green, teal, blue, dark teal on off-white), Route and Map-Pin Icon, 'tracparc' Wordmark, TracPrac Logo (horizontal lockup), Wordmark Typeface (bold rounded geometric lowercase sans-serif; exact font unidentifiable)

### Community 48 - "System Run Script"
Cohesion: 0.70
Nodes (4): call(), check(), jget(), run.sh script

### Community 49 - "Android Foreground Icon"
Cohesion: 0.83
Nodes (4): Android Icon Foreground (TracPrac Logo on Off-White), TracPrac Abstract Route/Pin Mark, TracPrac Brand, "tracparc" Lowercase Wordmark

### Community 52 - "Android Background Icon"
Cohesion: 0.67
Nodes (3): Android Icon Background (Adaptive Icon Background Asset), Blueprint / Technical-Drawing Style (Light Blue on Pale Blue), Construction Geometry: Concentric Circles, Dashed Triangle, Center Crosshair

### Community 53 - "Splash Icon Artwork"
Cohesion: 0.67
Nodes (3): Abstract Route-and-Pin Line Mark, TracPrac Logo (Splash Icon), tracparc Wordmark

## Knowledge Gaps
- **20 isolated node(s):** `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server`, `TracPrac Naming Conventions`, `Bruno Numeric Execution Order and Chained State` (+15 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 396 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **36 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Complaints & Home Screens` to `App Shell & Root Layout`, `Complaints & CRM Screens`, `Complaint & CRM Detail Screens`, `CRM Tests`, `Analytics & Loss Report`, `Complaints Tests`, `Client Auth & Custody Tests`, `Notifications Screen Test`, `Theme System & Tokens`, `Client Dependencies`, `Registry Screen Tests`, `Rates & Branding Screens`, `Custody Capture & Import Screens`, `Client Package Manifest`, `Outbox Engine`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `pilot-registry-api`, `tracparc/server` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Pilot Registry API` be split into smaller, more focused modules?**
  _Cohesion score 0.05651176133103844 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `Complaints & Home Screens` to `App Shell & Root Layout`, `Complaints & CRM Screens`, `Complaint & CRM Detail Screens`, `CRM Tests`, `Analytics & Loss Report`, `Complaints Tests`, `Client Auth & Custody Tests`, `Notifications Screen Test`, `Theme System & Tokens`, `Client Dependencies`, `Registry Screen Tests`, `Rates & Branding Screens`, `Custody Capture & Import Screens`, `Client Package Manifest`, `GPS Outbox Engine`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `Branding & Config Model` be split into smaller, more focused modules?**
  _Cohesion score 0.07684210526315789 - nodes in this community are weakly interconnected._
- **Why does `useTheme()` connect `Analytics & Loss Report` to `Complaints & Home Screens`, `Rates Screen`, `App Shell & Root Layout`, `Complaints & CRM Screens`, `Complaint & CRM Detail Screens`, `Branding Editor (Client)`, `Theme System & Tokens`, `Rates & Branding Screens`, `Custody Capture & Import Screens`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `Complaints & Home Screens` be split into smaller, more focused modules?**
  _Cohesion score 0.06842105263157895 - nodes in this community are weakly interconnected._