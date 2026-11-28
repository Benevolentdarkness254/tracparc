# Graph Report - tracparc  (2026-11-16)

## Corpus Check
- 35 files · ~22,978 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: .bru 7, (none) 2, .example 1)

## Summary
- 230 nodes · 553 edges · 13 communities (11 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 29 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `15687c13`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- main.go
- sync.test.ts
- Locate
- outbox.ts
- ingest.go
- auth.go
- testing.T
- AGENTS.md — TracPrac development home
- TracPrac — development home
- gps.test.ts
- gps_outbox.ts
- apiError
- tracparc/server

## God Nodes (most connected - your core abstractions)
1. `Pool` - 36 edges
2. `main()` - 31 edges
3. `WithTx()` - 24 edges
4. `identityOf()` - 22 edges
5. `respondErr()` - 13 edges
6. `myLoyalty()` - 13 edges
7. `IngestTx()` - 13 edges
8. `postComplaint()` - 10 edges
9. `postParcel()` - 9 edges
10. `patchComplaint()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `IngestTx()` --calls--> `Known()`  [INFERRED]
  server/internal/custody/ingest.go → server/internal/custody/state.go
- `TestTicket()` --calls--> `Ticket()`  [INFERRED]
  server/internal/complaint/complaint_test.go → server/internal/complaint/complaint.go
- `TestRoleMay()` --calls--> `roleMay()`  [INFERRED]
  server/internal/custody/state_test.go → server/internal/custody/ingest.go
- `IngestTx()` --calls--> `Allowed()`  [INFERRED]
  server/internal/custody/ingest.go → server/internal/custody/state.go
- `TestTierForBoundaries()` --calls--> `TierFor()`  [INFERRED]
  server/internal/loyalty/loyalty_test.go → server/internal/loyalty/loyalty.go

## Import Cycles
- None detected.

## Communities (13 total, 2 thin omitted)

### Community 0 - "main.go"
Cohesion: 0.18
Nodes (32): analytics(), crmCustomer(), crmTiers(), getParcel(), getPublicParcel(), getPublicTracking(), getRates(), getTracking() (+24 more)

### Community 1 - "sync.test.ts"
Cohesion: 0.11
Nodes (13): after, bad, before, db, f, flaky, m, mystery (+5 more)

### Community 2 - "Locate"
Cohesion: 0.16
Nodes (13): buildTracking(), trackingFromRow(), IndexOf(), Locate(), Milestones(), TestIndexOf(), TestLocateManifestAdvancesAboardParcels(), TestLocateRedundancy() (+5 more)

### Community 3 - "outbox.ts"
Cohesion: 0.17
Nodes (11): capture(), CaptureInput, drain(), DrainOptions, openDatabase(), OutboxRow, OutboxStatus, SCHEMA (+3 more)

### Community 4 - "ingest.go"
Cohesion: 0.10
Nodes (20): Event, Result, LogSender, Sender, callerPhone(), discountFor(), myLoyalty(), Ingest() (+12 more)

### Community 5 - "auth.go"
Cohesion: 0.15
Nodes (13): authenticate(), refreshSession(), verifyOtp(), Hash(), IssueAccess(), NewCode(), NewRefreshToken(), ParseAccess() (+5 more)

### Community 6 - "testing.T"
Cohesion: 0.10
Nodes (19): Config, IllegalTransition, TestTicket(), TestTransitionForwardOnly(), TestValidIssue(), Transition(), ValidIssue(), Load() (+11 more)

### Community 7 - "AGENTS.md — TracPrac development home"
Cohesion: 0.33
Nodes (5): AGENTS.md — TracPrac development home, Conventions, Non-negotiables (from the proposal — do not change silently), Ownership rule (this is what keeps the two homes honest), Stack

### Community 8 - "TracPrac — development home"
Cohesion: 0.40
Nodes (4): API testing, First commands, Layout, TracPrac — development home

### Community 9 - "gps.test.ts"
Cohesion: 0.14
Nodes (10): GpsHttpError, openGpsDatabase(), db, dup, id1, id2, parkedRow, pending (+2 more)

### Community 10 - "gps_outbox.ts"
Cohesion: 0.17
Nodes (11): captureGps(), drainGps(), GPS_SCHEMA, GpsCaptureInput, GpsDrainOptions, GpsPing, GpsRow, GpsSender (+3 more)

## Knowledge Gaps
- **1 isolated node(s):** `tracparc/server`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 73 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Pool` connect `main.go` to `Locate`, `ingest.go`, `auth.go`?**
  _High betweenness centrality (0.042) - this node is a cross-community bridge._
- **What connects `tracparc/server` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `sync.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `trackRow` connect `Locate` to `main.go`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `ingest.go` be split into smaller, more focused modules?**
  _Cohesion score 0.0975609756097561 - nodes in this community are weakly interconnected._
- **Why does `main()` connect `main.go` to `ingest.go`, `auth.go`, `testing.T`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `auth.go` be split into smaller, more focused modules?**
  _Cohesion score 0.1471861471861472 - nodes in this community are weakly interconnected._